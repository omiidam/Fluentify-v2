'use strict';

/* Provider capability registry for the existing AI gateway chain.
   Provider selection stays in server/ai.js; this module only describes what
   each configured gateway supports. Tool support was verified against the
   configured IranRouter and ArvanCloud endpoints: both accept OpenAI-style
   tool definitions, return tool_calls, and accept role:"tool" results. */

const PROVIDERS = {
  iranrouter: {
    id: 'iranrouter',
    name: 'IranRouter',
    supports_tools: true,
    supports_tool_results: true,
    supports_multiple_tool_calls: true,
    structured_output: 'not required by the Agent; JSON is parsed from content',
    streaming: 'not used; existing router sends stream:false',
  },
  arvancloud: {
    id: 'arvancloud',
    name: 'ArvanCloud',
    supports_tools: true,
    supports_tool_results: true,
    supports_multiple_tool_calls: true,
    structured_output: 'not required by the Agent; JSON is parsed from content',
    streaming: 'not used; existing router sends stream:false',
  },
  'openai-compatible': {
    id: 'openai-compatible',
    name: 'OpenAI-compatible gateway',
    supports_tools: true,
    supports_tool_results: true,
    supports_multiple_tool_calls: true,
    structured_output: 'not required by the Agent; JSON is parsed from content',
    streaming: 'not used; existing router sends stream:false',
  },
};

function providerIdFromUrl(baseUrl) {
  const url = String(baseUrl || '').toLowerCase();
  if (/iranrouter/i.test(url)) return 'iranrouter';
  if (/arvancloud/i.test(url)) return 'arvancloud';
  return 'openai-compatible';
}

function forConfig(cfg) {
  const id = providerIdFromUrl(cfg && cfg.base_url);
  const base = PROVIDERS[id] || PROVIDERS['openai-compatible'];
  return Object.assign({}, base, { id, model: cfg && cfg.model ? String(cfg.model) : '' });
}

function supportsTools(cfg) {
  return forConfig(cfg).supports_tools === true;
}

/* Tests use this to simulate a provider without native tool support. */
function setCapability(id, patch) {
  const key = String(id || '').trim();
  if (!key) return;
  if (!PROVIDERS[key]) PROVIDERS[key] = Object.assign({}, PROVIDERS['openai-compatible'], { id: key, name: key });
  Object.assign(PROVIDERS[key], patch || {});
}

function list() {
  return Object.values(PROVIDERS).map((row) => Object.assign({}, row));
}

module.exports = { PROVIDERS, providerIdFromUrl, forConfig, supportsTools, setCapability, list };
