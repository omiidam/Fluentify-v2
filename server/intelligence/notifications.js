'use strict';

/* Provider-independent notification delivery. Generation of events stays in
   proactive.js; this module only delivers already generated events. New
   channels (push, email) can be registered with registerProvider without
   changing the Agent. The current in-app channel is synchronous; a future
   provider can enqueue its own work and return a queued result. */

const providers = new Map();

const inAppProvider = {
  name: 'in_app',
  deliver: (userId, event) => ({ delivered: true, channel: 'in_app' }),
};

providers.set('in_app', inAppProvider);

function registerProvider(name, provider) {
  if (!name || !provider || typeof provider.deliver !== 'function') return false;
  providers.set(String(name), provider);
  return true;
}

function getProvider(name) {
  const key = String(name || 'in_app');
  return providers.get(key) || providers.get('in_app');
}

function deliver(userId, event, channel) {
  const provider = getProvider(channel || 'in_app');
  try {
    const result = provider.deliver(userId, event);
    return { ok: true, delivered: !!(result && result.delivered), channel: provider.name, result: result || {} };
  } catch (e) {
    return { ok: false, delivered: false, channel: provider.name, error: String(e && e.message || e) };
  }
}

function listProviders() {
  return [...providers.keys()];
}

module.exports = { registerProvider, getProvider, deliver, listProviders, providers };