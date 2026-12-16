'use strict';

/* Reliable outbound webhooks with Svix.

   Key events from the audit trail are sent to Svix as messages. Svix signs
   every request to customer endpoints for the Standard Webhooks spec, retries
   failed deliveries and keeps the delivery logs. When SVIX_API_KEY is empty,
   webhooks are off and the app works as before. */

const crypto = require('crypto');
const { Svix } = require('svix');

const APP_NAME = 'Fluentify';

let cachedKey = '';
let cachedClient = null;
let cachedApp = null;

function apiKey() {
  return String(process.env.SVIX_API_KEY || '').trim();
}

function appUid() {
  return String(process.env.SVIX_APP_ID || 'fluentify').trim() || 'fluentify';
}

function configured() {
  return !!apiKey();
}

/* One Svix client for the current API key. */
function client() {
  const key = apiKey();
  if (!key) throw new Error('SVIX_API_KEY is not set.');
  if (!cachedClient || cachedKey !== key) {
    cachedKey = key;
    cachedClient = new Svix(key);
    cachedApp = null;
  }
  return cachedClient;
}

/* The Svix application that holds the customer endpoints. Its UID is stable,
   so it can also be found in the Svix dashboard. */
async function application(svix) {
  const uid = appUid();
  if (!cachedApp || cachedApp.uid !== uid) {
    cachedApp = { uid, promise: svix.application.getOrCreate({ name: APP_NAME, uid }) };
  }
  try {
    return await cachedApp.promise;
  } catch (err) {
    cachedApp = null;
    throw err;
  }
}

/* Send one event through Svix. Resolves to the Svix message; rejects when
   SVIX_API_KEY is empty or Svix returns an error. */
async function send(eventType, payload, options = {}) {
  const svix = client();
  const app = await application(svix);
  const eventId = options.eventId || `evt_${crypto.randomUUID()}`;
  return svix.message.create(app.id, {
    eventType,
    eventId,
    payload: { ...payload, type: eventType, id: eventId },
  });
}

/* Fire-and-forget wrapper for request handlers: a webhook failure must not
   break the action that caused it. Svix handles retries after it accepts a
   message. */
function publish(eventType, payload, options = {}) {
  if (!configured()) return Promise.resolve(null);
  return send(eventType, payload, options).catch((err) => {
    const detail = (err && (err.body?.detail || err.message)) || 'unknown error';
    console.error(`[webhooks] could not send ${eventType}: ${detail}`);
    return null;
  });
}

/* One audit event becomes one Svix message. Customer endpoints filter on
   eventType in the Svix dashboard. */
function publishAudit({ action, actorId, actorEmail, target, meta, createdAt }) {
  if (!configured()) return Promise.resolve(null);
  return publish(action, {
    created_at: createdAt || new Date().toISOString(),
    actor: { id: actorId || null, email: actorEmail || null },
    target: target || null,
    data: meta || {},
  });
}

module.exports = { configured, send, publish, publishAudit, APP_NAME };
