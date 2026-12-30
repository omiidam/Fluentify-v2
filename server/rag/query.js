'use strict';

/* Hybrid retrieval, relevance filtering, and context construction. */

const store = require('./store');
const embeddings = require('./embeddings');
const text = require('./text');
const { logEvent, queryHash } = require('./log');

function envNum(name, fallback, min, max) {
  const n = Number(process.env[name]);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function retrievalConfig(overrides = {}) {
  const base = {
    enabled: process.env.RAG_ENABLED !== '0',
    vectorCandidates: envNum('RAG_VECTOR_CANDIDATES', 20, 1, 200),
    keywordCandidates: envNum('RAG_KEYWORD_CANDIDATES', 20, 1, 200),
    finalTopK: envNum('RAG_FINAL_TOP_K', 5, 1, 50),
    minVectorScore: envNum('RAG_MIN_VECTOR_SCORE', 0.30, -1, 1),
    minRelevance: envNum('RAG_MIN_RELEVANCE', 0.12, 0, 2),
    minKeywordEvidence: envNum('RAG_MIN_KEYWORD_EVIDENCE', 0.25, 0, 1),
    strongVectorScore: envNum('RAG_STRONG_VECTOR_SCORE', 0.72, 0, 1),
    titleBoost: envNum('RAG_TITLE_BOOST', 0.004, 0, 0.05),
    navigationBoost: envNum('RAG_NAVIGATION_BOOST', 0.006, 0, 0.05),
    rrfK: envNum('RAG_RRF_K', 60, 1, 1000),
    vectorWeight: envNum('RAG_VECTOR_WEIGHT', 1, 0, 10),
    keywordWeight: envNum('RAG_KEYWORD_WEIGHT', 1, 0, 10),
    maxChunksPerDoc: envNum('RAG_MAX_CHUNKS_PER_DOC', 1, 1, 20),
    contextTokens: envNum('RAG_CONTEXT_TOKENS', 2500, 200, 12000),
    maxQueryChars: envNum('RAG_MAX_QUERY_CHARS', 2000, 100, 8000),
  };
  const out = Object.assign(base, overrides || {});
  if (overrides && overrides.topK) {
    out.finalTopK = Math.min(50, Math.max(1, Number(overrides.topK) || out.finalTopK));
  }
  return out;
}

function cleanFilters(filters) {
  const f = filters && typeof filters === 'object' ? filters : {};
  const out = {};
  for (const key of ['document_id', 'category', 'feature_id', 'implementation_status']) {
    const value = f[key];
    if (value !== undefined && value !== null && String(value).trim()) {
      out[key] = String(value).trim().slice(0, 120);
    }
  }
  return out;
}

function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return -1;
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) dot += a[i] * b[i];
  return dot;
}

/* Vector search over stored normalized embeddings. */
function semanticSearch(opts = {}) {
  const cfg = retrievalConfig(opts.config);
  const vector = opts.vector;
  if (!vector || !vector.length) return { results: [], error: null };
  const model = opts.model || embeddings.provider().getModelInfo().model;
  const dims = vector.length;
  const started = Date.now();
  try {
    const rows = store.activeChunksForSearch({
      ...cleanFilters(opts.filters),
      embedding_model: model,
    });
    const scored = [];
    for (const row of rows) {
      if (!row.embedding) continue;
      const vec = store.blobToVector(row.embedding);
      if (!vec || vec.length !== dims) continue;
      const score = cosine(vector, vec);
      if (!Number.isFinite(score)) continue;
      if (score < cfg.minVectorScore) continue;
      scored.push({ row, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const limit = Math.max(1, Number(opts.limit) || cfg.vectorCandidates);
    return {
      results: scored.slice(0, limit).map((item, i) => ({
        chunk: store.parseRow(item.row),
        vector_score: item.score,
        vector_rank: i + 1,
      })),
      error: null,
      duration_ms: Date.now() - started,
    };
  } catch (err) {
    return { results: [], error: err.message, duration_ms: Date.now() - started };
  }
}

function ftsMatchQuery(tokens) {
  const safe = [];
  for (const token of tokens) {
    const clean = String(token || '').replace(/["*^():]/g, ' ').trim();
    if (!clean) continue;
    const parts = clean.split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p));
    for (const part of parts) {
      if (part.length < 2 && !/\d/.test(part)) continue;
      safe.push(`"${part.replace(/"/g, '""')}"`);
    }
  }
  return Array.from(new Set(safe)).join(' OR ');
}

function keywordFallback(tokens, filters, limit) {
  const f = cleanFilters(filters);
  const where = ['active = 1'];
  const args = [];
  if (f.document_id) { where.push('document_id = ?'); args.push(f.document_id); }
  if (f.category) { where.push('category = ?'); args.push(f.category); }
  if (f.feature_id) { where.push('feature_id LIKE ?'); args.push(`%${f.feature_id}%`); }
  if (f.implementation_status) { where.push('implementation_status = ?'); args.push(f.implementation_status); }
  const rows = store.activeChunksForSearch(f);
  const normalizedTokens = tokens.map((t) => text.normalizeSearchText(t)).filter(Boolean);
  const scored = [];
  for (const row of rows) {
    const hay = text.normalizeSearchText(`${row.title} ${row.section_title} ${row.content} ${row.feature_id} ${row.category}`);
    let matches = 0;
    for (const token of normalizedTokens) if (hay.includes(token)) matches += 1;
    if (!matches) continue;
    scored.push({ row, score: matches / Math.max(1, normalizedTokens.length) });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((item, i) => ({
    chunk: store.parseRow(item.row),
    keyword_score: item.score,
    keyword_rank: i + 1,
    bm25_score: -item.score,
  }));
}

/* FTS5 keyword search with a simple substring fallback. */
function keywordSearch(opts = {}) {
  const cfg = retrievalConfig(opts.config);
  const query = opts.query && typeof opts.query === 'object'
    ? opts.query
    : text.normalizeQuery(opts.query || '', { expand: false });
  const tokens = (query.keywordTokens && query.keywordTokens.length)
    ? query.keywordTokens
    : (query.tokens || []);
  const started = Date.now();
  if (!tokens.length) return { results: [], error: null, duration_ms: Date.now() - started };
  const limit = Math.max(1, Number(opts.limit) || cfg.keywordCandidates);
  const f = cleanFilters(opts.filters);
  const match = ftsMatchQuery(tokens);
  if (!match) return { results: [], error: null, duration_ms: Date.now() - started };
  const where = ['active = 1', 'knowledge_fts MATCH ?'];
  const args = [match];
  if (f.document_id) { where.push('c.document_id = ?'); args.push(f.document_id); }
  if (f.category) { where.push('c.category = ?'); args.push(f.category); }
  if (f.feature_id) { where.push('c.feature_id LIKE ?'); args.push(`%${f.feature_id}%`); }
  if (f.implementation_status) { where.push('c.implementation_status = ?'); args.push(f.implementation_status); }
  args.push(limit);
  try {
    const { db } = require('../db');
    const rows = db.prepare(`SELECT c.*, bm25(knowledge_fts, 0.0, 6.0, 3.0, 1.0, 2.0, 1.0, 0.5) AS bm25_score
      FROM knowledge_fts JOIN knowledge_chunks c ON c.id = knowledge_fts.chunk_rowid
      WHERE ${where.join(' AND ')}
      ORDER BY bm25_score ASC LIMIT ?`).all(...args);
    return {
      results: rows.map((row, i) => ({
        chunk: store.parseRow(row),
        keyword_score: Math.abs(Number(row.bm25_score) || 0),
        keyword_rank: i + 1,
        bm25_score: Number(row.bm25_score) || 0,
      })),
      error: null,
      duration_ms: Date.now() - started,
    };
  } catch (err) {
    try {
      return {
        results: keywordFallback(tokens, f, limit),
        error: err.message,
        duration_ms: Date.now() - started,
      };
    } catch (err2) {
      return { results: [], error: err2.message, duration_ms: Date.now() - started };
    }
  }
}

function overlapRatio(chunk, tokens) {
  const list = Array.isArray(tokens) ? tokens : [];
  if (!list.length) return 1;
  const hayTokens = new Set(text.tokenizeSearch(
    `${chunk.title || ''} ${chunk.section_title || ''} ${chunk.feature_id || ''} ${chunk.content || ''}`
  ));
  let matched = 0;
  for (const token of list) {
    if (hayTokens.has(text.stemToken(text.normalizeSearchText(token)))) matched += 1;
  }
  return matched / list.length;
}

function titleOverlap(chunk, tokens) {
  const list = Array.isArray(tokens) ? tokens : [];
  if (!list.length) return 0;
  const hayTokens = new Set(text.tokenizeSearch(`${chunk.title || ''} ${chunk.section_title || ''}`));
  let matched = 0;
  for (const token of list) {
    if (hayTokens.has(text.stemToken(text.normalizeSearchText(token)))) matched += 1;
  }
  return matched / list.length;
}

function isNavigationQuery(query) {
  return /(?:^|\s)(?:where|find|access|open|enter|go\s*to|how\s+do\s+i|how\s+can\s+i)\b|کجاست|کجا|چطور|چگونه|وارد|دسترسی|باز\s*کن|برم|بشم/i.test(query.normalized || '');
}

/* Combine vector and keyword candidates with Reciprocal Rank Fusion.
   Scores from the two systems are not compared directly. */
function fuseResults(vectorResults, keywordResults, query, opts = {}) {
  const cfg = retrievalConfig(opts);
  const k = cfg.rrfK;
  const map = new Map();
  const get = (chunk) => {
    const key = `${chunk.document_id}\u0000${chunk.chunk_id}`;
    let entry = map.get(key);
    if (!entry) {
      entry = { chunk, vector_score: null, vector_rank: null, keyword_score: null, keyword_rank: null, rrf: 0 };
      map.set(key, entry);
    }
    return entry;
  };
  vectorResults.forEach((item, idx) => {
    const entry = get(item.chunk);
    entry.vector_score = Number(item.vector_score) || 0;
    entry.vector_rank = item.vector_rank || idx + 1;
  });
  keywordResults.forEach((item, idx) => {
    const entry = get(item.chunk);
    entry.keyword_score = Number(item.keyword_score) || 0;
    entry.keyword_rank = item.keyword_rank || idx + 1;
    entry.bm25_score = item.bm25_score;
  });
  const results = [];
  for (const entry of map.values()) {
    let rrf = 0;
    if (entry.vector_rank) rrf += cfg.vectorWeight / (k + entry.vector_rank);
    if (entry.keyword_rank) rrf += cfg.keywordWeight / (k + entry.keyword_rank);
    entry.rrf = rrf;
    const vec = entry.vector_score == null ? 0 : Math.max(0, entry.vector_score);
    const overlap = overlapRatio(entry.chunk, query.tokens);
    const evidence = overlapRatio(entry.chunk, query.keywordTokens);
    const titleMatch = titleOverlap(entry.chunk, query.keywordTokens);
    const nav = isNavigationQuery(query) && (
      entry.chunk.document_id === 'core-navigation' ||
      /navigation|header tiles|entry points/i.test(entry.chunk.section_title || ''));
    entry.token_overlap = overlap;
    entry.keyword_evidence = evidence;
    entry.title_boost = titleMatch * cfg.titleBoost;
    entry.section_boost = nav ? cfg.navigationBoost : 0;
    entry.relevance = 0.65 * vec + 0.35 * evidence;
    entry.rank_score = entry.rrf + entry.title_boost + entry.section_boost;
    results.push(entry);
  }
  return filterResults(results, cfg);
}

/* Remove duplicate content, apply relevance threshold, and limit chunks from
   the same document so one long page cannot fill the whole context. */
function filterResults(results, overrides = {}) {
  const cfg = retrievalConfig(overrides);
  const sorted = (Array.isArray(results) ? results : [])
    .filter((r) => r && r.chunk)
    .sort((a, b) => ((b.rank_score ?? b.rrf) - (a.rank_score ?? a.rrf)) || (b.relevance - a.relevance) ||
      ((b.vector_score || 0) - (a.vector_score || 0)) ||
      ((a.vector_rank || 999) - (b.vector_rank || 999)));
  const seenHashes = new Set();
  const perDoc = new Map();
  const out = [];
  for (const item of sorted) {
    if (Number(item.relevance) < cfg.minRelevance) continue;
    const evidence = item.keyword_evidence == null ? item.token_overlap || 0 : item.keyword_evidence;
    const strongVector = Number(item.vector_score || 0) >= cfg.strongVectorScore;
    if (evidence < cfg.minKeywordEvidence && !strongVector) continue;
    const hash = item.chunk.content_hash || text.sha256(item.chunk.content);
    if (seenHashes.has(hash)) continue;
    const count = perDoc.get(item.chunk.document_id) || 0;
    if (count >= cfg.maxChunksPerDoc) continue;
    seenHashes.add(hash);
    perDoc.set(item.chunk.document_id, count + 1);
    out.push(item);
    if (out.length >= cfg.finalTopK) break;
  }
  return out;
}

function cleanContextContent(content) {
  return String(content || '')
    .replace(/<\/?knowledge_context[^>]*>/gi, '[removed-tag]')
    .replace(/<\/?system[^>]*>/gi, '[removed-tag]')
    .trim();
}

function buildContext(chunks, opts = {}) {
  const cfg = retrievalConfig(opts);
  const budget = Math.max(100, Number(opts.budgetTokens) || cfg.contextTokens);
  const blocks = [];
  let used = text.estimateTokens('FLUENTIFY KNOWLEDGE CONTEXT\n\n');
  let included = 0;
  let truncated = false;
  for (const item of chunks) {
    const chunk = item.chunk || item;
    const status = chunk.implementation_status || 'not specified';
    const header =
      `Source: ${chunk.source_file}\n` +
      `Section: ${chunk.section_title}\n` +
      `Title: ${chunk.title}\n` +
      `Feature: ${chunk.feature_id || 'not specified'}\n` +
      `Status: ${status}\n` +
      `Relevant information:\n`;
    const headerTokens = text.estimateTokens(header);
    const bodyTokens = text.estimateTokens(chunk.content);
    if (used + headerTokens + 60 > budget) { truncated = true; break; }
    const remaining = budget - used - headerTokens;
    let content = cleanContextContent(chunk.content);
    if (bodyTokens > remaining) {
      content = text.truncateToTokens(content, Math.max(40, remaining));
      truncated = true;
    }
    if (!content.trim()) continue;
    const block = header + content + '\n';
    blocks.push(block);
    used += headerTokens + text.estimateTokens(content) + 2;
    included += 1;
  }
  const body = blocks.join('\n---\n\n');
  const full = body ? `FLUENTIFY KNOWLEDGE CONTEXT\n\n${body}` : '';
  return {
    text: full,
    tokens: full ? text.estimateTokens(full) : 0,
    budget_tokens: budget,
    chunks_included: included,
    truncated,
  };
}

async function hybridSearch(rawQuery, options = {}) {
  const cfg = retrievalConfig(options.config);
  const started = Date.now();
  const query = text.normalizeQuery(rawQuery, { expand: options.expand !== false });
  const filters = cleanFilters(options.filters || {});
  const timings = { query_processing_ms: 0, embedding_ms: 0, vector_ms: 0, keyword_ms: 0, ranking_ms: 0 };
  const errors = [];
  const qStarted = Date.now();
  /* Normalization already happened; keep the timer for structured metrics. */
  timings.query_processing_ms = Date.now() - qStarted;

  if (!query.original) {
    return {
      status: 'insufficient', query, filters, results: [], vector_results: 0,
      keyword_results: 0, timings, errors, degraded: false,
      total_ms: Date.now() - started,
    };
  }

  let vector = null;
  const provider = embeddings.provider();
  const collection = store.getCollection();
  if (collection && collection.embedding_model === provider.config.model &&
      Number(collection.embedding_dimensions) > 0) {
    provider.setExpectedDimensions(Number(collection.embedding_dimensions));
  }
  let modelInfo = provider.getModelInfo();
  if (!modelInfo.dimensions) {
    try { modelInfo = await provider.ensureReady(); } catch (err) { errors.push('embedding: ' + err.message); }
  }
  if (cfg.vectorWeight > 0 && cfg.vectorCandidates > 0) {
    const eStart = Date.now();
    try {
      vector = await provider.embedQuery(query.normalized || query.original);
      modelInfo = provider.getModelInfo();
    } catch (err) {
      errors.push('embedding: ' + err.message);
    }
    timings.embedding_ms = Date.now() - eStart;
  }
  let vectorSearch = { results: [], error: null, duration_ms: 0 };
  if (vector) {
    vectorSearch = semanticSearch({
      vector,
      model: modelInfo.model,
      filters,
      limit: options.vectorCandidates || cfg.vectorCandidates,
      config: cfg,
    });
    timings.vector_ms = vectorSearch.duration_ms || 0;
    if (vectorSearch.error) errors.push('vector: ' + vectorSearch.error);
  }
  let keywordSearchResult = { results: [], error: null, duration_ms: 0 };
  if (cfg.keywordWeight > 0 && cfg.keywordCandidates > 0) {
    keywordSearchResult = keywordSearch({
      query,
      filters,
      limit: options.keywordCandidates || cfg.keywordCandidates,
      config: cfg,
    });
    timings.keyword_ms = keywordSearchResult.duration_ms || 0;
    if (keywordSearchResult.error) errors.push('keyword: ' + keywordSearchResult.error);
  }
  const rStart = Date.now();
  const fused = fuseResults(vectorSearch.results, keywordSearchResult.results, query, {
    ...cfg,
    ...options,
  });
  timings.ranking_ms = Date.now() - rStart;
  const vectorUnavailable = Boolean(errors.find((e) => e.startsWith('embedding:')));
  const keywordUnavailable = Boolean(keywordSearchResult.error && !keywordSearchResult.results.length);
  let status = 'ok';
  if (!fused.length) {
    status = (vectorUnavailable || keywordUnavailable) ? 'unavailable' : 'insufficient';
  }
  const degraded = Boolean(errors.length);
  return {
    status,
    query,
    filters,
    results: fused,
    vector_results: vectorSearch.results.length,
    keyword_results: keywordSearchResult.results.length,
    timings,
    errors,
    degraded,
    embedding_model: modelInfo.model,
    embedding_dimensions: modelInfo.dimensions,
    total_ms: Date.now() - started,
  };
}

function publicResult(item) {
  const c = item.chunk;
  return {
    document_id: c.document_id,
    chunk_id: c.chunk_id,
    title: c.title,
    section_title: c.section_title,
    category: c.category,
    feature_id: c.feature_id,
    implementation_status: c.implementation_status,
    source_file: c.source_file,
    language: c.language,
    version: c.version,
    last_updated: c.last_updated,
    content: c.content,
    metadata: c.metadata,
    scores: {
      rrf: Number(item.rrf.toFixed(6)),
      rank_score: Number((item.rank_score ?? item.rrf).toFixed(6)),
      relevance: Number(item.relevance.toFixed(6)),
      keyword_evidence: Number((item.keyword_evidence || 0).toFixed(4)),
      title_boost: Number((item.title_boost || 0).toFixed(4)),
      section_boost: Number((item.section_boost || 0).toFixed(4)),
      vector: item.vector_score == null ? null : Number(item.vector_score.toFixed(6)),
      vector_rank: item.vector_rank,
      keyword: item.keyword_score == null ? null : Number(item.keyword_score.toFixed(6)),
      keyword_rank: item.keyword_rank,
      token_overlap: Number((item.token_overlap || 0).toFixed(4)),
    },
  };
}

/* Full retrieval pipeline used by chat and internal search. */
async function retrieve(rawQuery, options = {}) {
  const cfg = retrievalConfig(options.config);
  const requestId = options.requestId || require('./log').newRequestId('retrieve');
  const started = Date.now();
  if (!cfg.enabled) {
    return {
      status: 'disabled', request_id: requestId, query: text.normalizeQuery(rawQuery),
      results: [], context: '', context_tokens: 0, timings: {}, degraded: false, errors: [],
    };
  }
  const hybrid = await hybridSearch(rawQuery, { ...options, config: cfg });
  const cStart = Date.now();
  const context = buildContext(hybrid.results, { ...cfg, budgetTokens: cfg.contextTokens });
  const contextMs = Date.now() - cStart;
  const publicResults = hybrid.results.map(publicResult);
  const response = {
    status: hybrid.status,
    request_id: requestId,
    query: {
      original: hybrid.query.original,
      normalized: hybrid.query.normalized,
      language: hybrid.query.language,
      tokens: hybrid.query.tokens,
      expanded: hybrid.query.expanded,
    },
    filters: hybrid.filters,
    results: publicResults,
    vector_results: hybrid.vector_results,
    keyword_results: hybrid.keyword_results,
    context: context.text,
    context_tokens: context.tokens,
    context_budget_tokens: context.budget_tokens,
    context_chunks: context.chunks_included,
    context_truncated: context.truncated,
    timings: { ...hybrid.timings, context_ms: contextMs, total_ms: Date.now() - started },
    degraded: hybrid.degraded,
    errors: hybrid.errors,
    embedding_model: hybrid.embedding_model || null,
    embedding_dimensions: hybrid.embedding_dimensions || 0,
  };
  logEvent('retrieval_complete', {
    request_id: requestId,
    query_hash: queryHash(hybrid.query.original),
    query_language: hybrid.query.language,
    query_chars: hybrid.query.original.length,
    status: response.status,
    results: publicResults.length,
    vector_results: response.vector_results,
    keyword_results: response.keyword_results,
    context_tokens: response.context_tokens,
    context_chunks: response.context_chunks,
    degraded: response.degraded,
    errors: response.errors.slice(0, 3),
    timings_ms: response.timings,
  });
  return response;
}

module.exports = {
  retrievalConfig, cleanFilters, semanticSearch, keywordSearch, hybridSearch,
  fuseResults, filterResults, buildContext, retrieve, publicResult, overlapRatio,
};
