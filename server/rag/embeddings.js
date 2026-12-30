'use strict';

/* Embedding provider abstraction. The default provider uses the existing
   IranRouter OpenAI-compatible endpoint with BAAI/bge-m3 (multilingual,
   1024 dimensions, Persian + English). It is configured independently from
   the DeepSeek chat model through EMBEDDING_* environment variables. */

const ai = require('../ai');

const DEFAULT_MODEL = 'baai/bge-m3';

function envNumber(name, fallback, min, max) {
  const n = Number(process.env[name]);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function providerConfig() {
  const base = String(
    process.env.EMBEDDING_BASE_URL || process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || ''
  ).trim().replace(/\/+$/, '');
  const key = String(
    process.env.EMBEDDING_API_KEY || process.env.AI_API_KEY || process.env.OPENAI_API_KEY || ''
  ).trim();
  const usingFallbackBuiltin = !base && !key;
  const finalBase = base || ai.IRANROUTER.base_url;
  const finalKey = key || ai.IRANROUTER.api_key;
  return {
    provider: 'openai-compatible',
    base_url: finalBase,
    api_key: finalKey,
    model: String(process.env.EMBEDDING_MODEL || DEFAULT_MODEL).trim(),
    dimensions: envNumber('EMBEDDING_DIMENSIONS', 0, 0, 8192),
    batch_size: envNumber('EMBEDDING_BATCH_SIZE', 32, 1, 128),
    timeout_ms: envNumber('EMBEDDING_TIMEOUT_MS', 30000, 1000, 120000),
    retries: envNumber('EMBEDDING_RETRIES', 3, 0, 6),
  };
}

function embedUrl(base) {
  const value = String(base || '').replace(/\/+$/, '');
  if (/\/embeddings$/i.test(value)) return value;
  return value + '/embeddings';
}

function validateVector(vec, expectedDims) {
  if (!Array.isArray(vec) || !vec.length) throw new Error('embedding provider returned an empty vector');
  if (expectedDims && vec.length !== expectedDims) {
    throw new Error(`embedding dimension mismatch: expected ${expectedDims}, got ${vec.length}`);
  }
  let sum = 0;
  for (const x of vec) {
    if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error('embedding contains a non-finite value');
    sum += x * x;
  }
  const norm = Math.sqrt(sum);
  if (!norm || !Number.isFinite(norm)) throw new Error('embedding vector has zero norm');
  return norm;
}

function normalizeVector(vec) {
  let sum = 0;
  for (const x of vec) sum += x * x;
  const norm = Math.sqrt(sum) || 1;
  return vec.map((x) => x / norm);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestEmbeddings(cfg, inputs) {
  const url = embedUrl(cfg.base_url);
  const body = { model: cfg.model, input: inputs };
  let lastErr = null;
  for (let attempt = 0; attempt <= cfg.retries; attempt += 1) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), cfg.timeout_ms);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.api_key}`,
        },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { json = null; }
      if (!res.ok) {
        const reason = json && json.error && (json.error.message || json.error.reason || json.error) ||
          text.slice(0, 200).replace(/sk-[^\s]+/g, '[redacted]');
        const err = new Error(`embedding provider answered ${res.status}: ${reason}`);
        err.retryable = res.status === 429 || res.status >= 500;
        if (res.status === 401 || res.status === 403) err.retryable = false;
        throw err;
      }
      if (!json || !Array.isArray(json.data)) {
        throw new Error('embedding provider returned an invalid response');
      }
      if (json.data.length !== inputs.length) {
        throw new Error(`embedding provider returned ${json.data.length} vectors for ${inputs.length} inputs`);
      }
      const vectors = json.data
        .slice()
        .sort((a, b) => (a.index || 0) - (b.index || 0))
        .map((row) => row.embedding);
      return {
        vectors,
        usage: json.usage || null,
        model: json.model || cfg.model,
      };
    } catch (err) {
      lastErr = err;
      const retryable = err.retryable !== false && attempt < cfg.retries;
      if (!retryable) break;
      const wait = 400 * Math.pow(2, attempt);
      await sleep(wait);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('embedding request failed');
}

class OpenAICompatibleEmbeddingProvider {
  constructor(config) {
    this.config = config;
    this.observedDimensions = config.dimensions || 0;
    this._queryCache = new Map();
    this.info = {
      provider: 'openai-compatible',
      model: config.model,
      dimensions: this.observedDimensions,
      normalized: true,
      base_url: config.base_url,
    };
  }

  getModelInfo() {
    return {
      provider: this.info.provider,
      model: this.info.model,
      dimensions: this.observedDimensions,
      normalized: true,
    };
  }

  setExpectedDimensions(dims) {
    if (dims > 0) this.observedDimensions = dims;
  }

  _checkVectors(vectors) {
    const dims = this.observedDimensions || (vectors[0] && vectors[0].length) || 0;
    if (!dims) throw new Error('embedding provider returned no dimensions');
    if (this.observedDimensions && vectors[0] && vectors[0].length !== this.observedDimensions) {
      throw new Error(`embedding dimension mismatch: collection uses ${this.observedDimensions}, provider returned ${vectors[0].length}`);
    }
    const out = vectors.map((vec) => {
      validateVector(vec, dims);
      return normalizeVector(vec);
    });
    this.observedDimensions = dims;
    this.info.dimensions = dims;
    return out;
  }

  async _embed(inputs) {
    if (!inputs.length) return [];
    const cfg = this.config;
    if (!cfg.base_url || !cfg.api_key) throw new Error('embedding provider is not configured');
    const result = await requestEmbeddings(cfg, inputs);
    return { vectors: this._checkVectors(result.vectors), usage: result.usage, model: result.model };
  }

  async ensureReady() {
    if (this.observedDimensions > 0) return this.getModelInfo();
    const res = await this._embed(['dimension probe']);
    if (!res.vectors.length) throw new Error('embedding provider returned no probe vector');
    return this.getModelInfo();
  }

  async embedQuery(text) {
    const input = String(text || '').trim();
    if (!input) throw new Error('cannot embed an empty query');
    const key = `${this.config.model}\u0000${input}`;
    if (this._queryCache.has(key)) return this._queryCache.get(key);
    const res = await this._embed([input]);
    const vector = res.vectors[0];
    if (this._queryCache.size >= 200) {
      const first = this._queryCache.keys().next().value;
      this._queryCache.delete(first);
    }
    this._queryCache.set(key, vector);
    return vector;
  }

  async embedDocuments(texts) {
    const list = (Array.isArray(texts) ? texts : []).map((t) => String(t || '').trim());
    if (list.some((t) => !t)) throw new Error('cannot embed an empty document chunk');
    const out = [];
    let tokens = 0;
    for (let i = 0; i < list.length; i += this.config.batch_size) {
      const batch = list.slice(i, i + this.config.batch_size);
      const res = await this._embed(batch);
      out.push(...res.vectors);
      if (res.usage && Number(res.usage.total_tokens)) tokens += Number(res.usage.total_tokens);
    }
    return out;
  }
}

let singleton = null;
function provider() {
  if (!singleton) singleton = new OpenAICompatibleEmbeddingProvider(providerConfig());
  return singleton;
}
function resetProvider() {
  singleton = null;
}

module.exports = {
  OpenAICompatibleEmbeddingProvider,
  provider,
  resetProvider,
  providerConfig,
  validateVector,
  normalizeVector,
  embedUrl,
};
