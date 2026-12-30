'use strict';

/* Knowledge Base ingestion for the RAG index.
   Reads the Phase 1 manifest, validates paths, chunks Markdown/JSON documents,
   avoids re-embedding unchanged content, and stores chunks + metadata + vectors
   in SQLite. */

const fs = require('fs');
const path = require('path');
const { db } = require('../db');
const store = require('./store');
const embeddings = require('./embeddings');
const text = require('./text');
const { logEvent, newRequestId } = require('./log');

const DEFAULT_KB_ROOT = path.resolve(__dirname, '..', '..', 'fluentify-ai');
const KB_ROOT = process.env.RAG_KB_ROOT ? path.resolve(process.env.RAG_KB_ROOT) : DEFAULT_KB_ROOT;
const MANIFEST_PATH = path.join(KB_ROOT, 'knowledge', 'manifest.json');
/* Only reference documentation is indexed. The manifest also lists
   agent/system-prompt.md; that is instruction text for the prompt, not
   application reference data, so it stays out of the retrieval index. */
const ALLOWED_DIRS = ['knowledge'];
const MAX_FILE_BYTES = 2 * 1024 * 1024;

function ragOptions() {
  const num = (name, fallback, min, max) => {
    const n = Number(process.env[name]);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  return {
    targetTokens: num('RAG_CHUNK_TARGET_TOKENS', 500, 100, 2000),
    maxTokens: num('RAG_CHUNK_MAX_TOKENS', 800, 150, 4000),
    overlapTokens: num('RAG_CHUNK_OVERLAP_TOKENS', 80, 0, 500),
  };
}

function resolveKnowledgePath(manifestPath) {
  const raw = String(manifestPath || '').replace(/\\/g, '/');
  if (!raw || raw.startsWith('/') || raw.includes('\0')) throw new Error('invalid document path');
  const normalized = path.posix.normalize(raw);
  if (normalized === '..' || normalized.startsWith('../')) throw new Error('path traversal is not allowed');
  if (!ALLOWED_DIRS.some((dir) => normalized === dir || normalized.startsWith(dir + '/'))) {
    throw new Error('document path is outside approved Knowledge Base directories');
  }
  if (!/\.(md|json)$/i.test(normalized)) throw new Error('only Markdown and JSON documents are supported');
  const full = path.resolve(KB_ROOT, normalized);
  const base = path.resolve(KB_ROOT);
  if (full !== base && !full.startsWith(base + path.sep)) {
    throw new Error('document path resolves outside the Knowledge Base');
  }
  return { relative: normalized, full };
}

function readManifest() {
  const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
  const manifest = JSON.parse(raw);
  if (!manifest || !Array.isArray(manifest.documents)) {
    throw new Error('Knowledge Base manifest is missing a documents array');
  }
  return manifest;
}

function documentMetaFromManifest(manifest, entry) {
  return {
    document_id: String(entry.id || '').trim(),
    source_file: String(entry.path || '').trim(),
    category: String(entry.category || '').trim(),
    manifest_version: String(entry.version || manifest.version || '').trim(),
    manifest_last_updated: String(entry.last_updated || manifest.last_updated || '').trim(),
    implementation_status: entry.implementation_status == null ? null : String(entry.implementation_status),
    related_feature_ids: Array.isArray(entry.related_feature_ids) ? entry.related_feature_ids.slice() : [],
  };
}

function chunkDocument(markdown, parsed, manifestDoc, manifestEntry, opts) {
  const meta = parsed.meta || {};
  const title = text.cleanWhitespace(meta.name || parsed.title || manifestDoc.document_id);
  const featureId = meta.feature_id ||
    (manifestDoc.related_feature_ids[0] || '') ||
    manifestDoc.document_id;
  const status = meta.implementation_status ||
    (manifestDoc.implementation_status || null);
  const version = String(meta.version || manifestDoc.manifest_version || '');
  const lastUpdated = String(meta.last_updated || manifestDoc.manifest_last_updated || '');
  const sections = [];
  const profile = text.featureProfileSection(meta);
  if (profile) sections.push(profile);
  sections.push(...(parsed.sections || []));
  const chunks = [];
  const seenHashes = new Set();
  let index = 0;
  for (const section of sections) {
    const content = text.sanitizeIndexText(section.content);
    if (!content) continue;
    /* Status-only sections repeat the same word in every feature doc and
       already live in chunk metadata + the Feature Profile section. */
    if (/implementation status/i.test(section.title) &&
        /^(?:IMPLEMENTED|PARTIALLY_IMPLEMENTED|PLANNED|DISABLED|UNKNOWN)$/i.test(
          content.replace(/[`*]/g, '').replace(/\s+/g, ''))) {
      continue;
    }
    const pieces = text.splitText(content, opts);
    pieces.forEach((piece, pieceIndex) => {
      const clean = text.cleanWhitespace(piece);
      if (!clean) return;
      const sectionTitle = section.title + (pieces.length > 1 ? ` (part ${pieceIndex + 1})` : '');
      const contentHash = text.sha256(`${sectionTitle}\n${clean}`);
      if (seenHashes.has(contentHash)) return;
      seenHashes.add(contentHash);
      index += 1;
      chunks.push({
        document_id: manifestDoc.document_id,
        chunk_id: `c${String(index).padStart(3, '0')}`,
        title,
        category: manifestDoc.category,
        feature_id: featureId,
        implementation_status: status,
        source_file: manifestDoc.source_file,
        section_title: sectionTitle,
        content: clean,
        language: text.detectLanguage(clean),
        version,
        last_updated: lastUpdated,
        metadata: {
          document_title: title,
          feature_name: meta.name || title,
          manifest_category: manifestDoc.category,
          feature_category: meta.category || null,
          related_feature_ids: manifestDoc.related_feature_ids,
          availability: meta.availability || null,
          target_users: meta.target_users || null,
          navigation_path: meta.navigation_path || null,
          capabilities: meta.capabilities || null,
          limitations: meta.limitations || null,
          chunk_index: index,
          chunk_parts: pieces.length,
          part: pieceIndex + 1,
        },
        content_hash: contentHash,
        embedding_model: '',
        embedding: null,
      });
    });
  }
  return { title, chunks, meta };
}

function loadDocument(manifest, entry, opts) {
  const manifestDoc = documentMetaFromManifest(manifest, entry);
  if (!manifestDoc.document_id) throw new Error('manifest entry is missing id');
  const resolved = resolveKnowledgePath(manifestDoc.source_file);
  const realFull = fs.realpathSync(resolved.full);
  const realRoot = fs.realpathSync(KB_ROOT);
  if (realFull !== realRoot && !realFull.startsWith(realRoot + path.sep)) {
    throw new Error('document path resolves outside the Knowledge Base');
  }
  const stat = fs.statSync(resolved.full);
  if (!stat.isFile()) throw new Error('document path is not a file');
  if (stat.size > MAX_FILE_BYTES) throw new Error('document is larger than the 2 MB limit');
  const raw = fs.readFileSync(resolved.full, 'utf8');
  let parsed;
  if (/\.json$/i.test(resolved.relative)) {
    let data;
    try { data = JSON.parse(raw); } catch (e) { throw new Error('invalid JSON document: ' + e.message); }
    parsed = text.jsonSections(data, manifestDoc.document_id);
  } else {
    parsed = text.markdownSections(raw, manifestDoc.document_id);
  }
  const rawMeta = parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {};
  const docHash = text.sha256(raw + '\n' + JSON.stringify({
    id: entry.id, path: entry.path, category: entry.category,
    implementation_status: entry.implementation_status,
    related_feature_ids: entry.related_feature_ids || [],
    version: entry.version, last_updated: entry.last_updated,
  }));
  const doc = chunkDocument(raw, parsed, manifestDoc, entry, opts);
  return {
    ...manifestDoc,
    source_file: resolved.relative,
    title: doc.title,
    content_hash: docHash,
    chunks: doc.chunks,
    meta: rawMeta,
  };
}

function markDocumentFailed(doc, error, existing) {
  try {
    store.upsertDocumentMeta({
      document_id: doc.document_id,
      source_file: doc.source_file || (existing && existing.source_file) || '',
      title: doc.title || (existing && existing.title) || '',
      category: doc.category || (existing && existing.category) || '',
      version: doc.version || (existing && existing.version) || '',
      last_updated: doc.last_updated || (existing && existing.last_updated) || '',
      content_hash: (existing && existing.content_hash) || '',
      chunk_count: existing ? existing.chunk_count : 0,
      status: 'failed',
      error: String(error || 'ingestion failed').slice(0, 500),
    });
  } catch (e) { /* best effort */ }
}

async function ingest(options = {}) {
  const started = Date.now();
  const requestId = options.requestId || newRequestId('ingest');
  const opts = ragOptions();
  const stats = {
    request_id: requestId,
    mode: options.force || options.mode === 'full' ? 'full' : 'incremental',
    documents_discovered: 0,
    documents_ineligible: 0,
    documents_indexed: 0,
    documents_skipped: 0,
    documents_failed: 0,
    documents_deleted: 0,
    chunks_generated: 0,
    chunks_reused: 0,
    embeddings_created: 0,
    errors: [],
    duration_ms: 0,
  };
  let manifest;
  try {
    manifest = readManifest();
  } catch (err) {
    store.updateCollectionStatus({ status: 'error', error: err.message });
    logEvent('ingest_failed', { request_id: requestId, error: err.message, duration_ms: Date.now() - started });
    throw err;
  }

  const provider = embeddings.provider();
  let modelInfo = null;
  const existingCollection = store.ensureCollection();
  if (existingCollection.embedding_model === provider.config.model &&
      Number(existingCollection.embedding_dimensions) > 0) {
    provider.setExpectedDimensions(Number(existingCollection.embedding_dimensions));
  }
  try {
    modelInfo = await provider.ensureReady();
  } catch (err) {
    /* Keyword search can still work without embeddings, but ingestion cannot
       index new vectors. Record the failure and keep existing data. */
    store.updateCollectionStatus({ status: 'error', error: 'embedding provider unavailable: ' + err.message });
    logEvent('ingest_failed', {
      request_id: requestId, stage: 'embedding_provider', error: err.message,
      duration_ms: Date.now() - started,
    });
    throw new Error('embedding provider unavailable: ' + err.message);
  }

  const collection = store.ensureCollection();
  let forceFull = !!(options.force || options.mode === 'full');
  if (collection.embedding_model && collection.embedding_model !== modelInfo.model) forceFull = true;
  if (collection.embedding_dimensions && Number(collection.embedding_dimensions) !== Number(modelInfo.dimensions)) forceFull = true;
  if (forceFull) {
    store.deleteAllIndex();
    stats.mode = 'full';
  }

  const existingDocs = forceFull ? new Map() : store.documentRows();
  const requestedIds = Array.isArray(options.documentIds) && options.documentIds.length
    ? new Set(options.documentIds.map((id) => String(id))) : null;
  const allEntries = manifest.documents.filter((entry) => entry && typeof entry === 'object' &&
    (!requestedIds || requestedIds.has(String(entry.id || ''))));
  stats.documents_discovered = allEntries.length;
  const entries = [];
  for (const entry of allEntries) {
    const id = String(entry.id || '').trim();
    const p = String(entry.path || '').replace(/\\/g, '/');
    const eligible = /^(md|json)$/i.test(path.posix.extname(p).slice(1)) &&
      ALLOWED_DIRS.some((dir) => path.posix.normalize(p).startsWith(dir + '/'));
    if (!eligible) {
      stats.documents_ineligible += 1;
      if (id && existingDocs.has(id)) {
        store.deleteDocument(id);
        stats.documents_deleted += 1;
      }
      continue;
    }
    entries.push(entry);
  }
  const seen = new Set();
  const plans = [];
  const failures = [];

  for (const entry of entries) {
    const manifestDoc = documentMetaFromManifest(manifest, entry);
    const id = manifestDoc.document_id;
    if (!id) {
      stats.documents_failed += 1;
      failures.push({ document_id: '', error: 'manifest entry is missing id' });
      stats.errors.push({ document_id: '', error: 'manifest entry is missing id' });
      continue;
    }
    if (seen.has(id)) {
      stats.documents_failed += 1;
      failures.push({ document_id: id, error: 'duplicate document id in manifest' });
      stats.errors.push({ document_id: id, error: 'duplicate document id in manifest' });
      continue;
    }
    seen.add(id);
    let loaded;
    try {
      loaded = loadDocument(manifest, entry, opts);
    } catch (err) {
      stats.documents_failed += 1;
      failures.push({ document_id: id, error: err.message });
      stats.errors.push({ document_id: id, error: err.message });
      markDocumentFailed(manifestDoc, err.message, existingDocs.get(id));
      continue;
    }
    const existing = existingDocs.get(id);
    if (!forceFull && existing && existing.content_hash === loaded.content_hash &&
        existing.status === 'indexed') {
      stats.documents_skipped += 1;
      continue;
    }
    const oldEmb = existing ? store.oldEmbeddingsForDocument(id, modelInfo.model) : new Map();
    const pending = [];
    for (const chunk of loaded.chunks) {
      chunk.embedding_model = modelInfo.model;
      const reused = oldEmb.get(chunk.content_hash);
      if (reused) {
        chunk.embedding = reused;
        stats.chunks_reused += 1;
      } else {
        pending.push(chunk);
      }
    }
    plans.push({ loaded, existing, chunks: loaded.chunks, pending, failed: false, error: '' });
  }

  /* Documents removed from the manifest are removed from the index. A
     single-document update must not delete the other documents. */
  if (!requestedIds) {
    for (const id of existingDocs.keys()) {
      if (!seen.has(id)) {
        store.deleteDocument(id);
        stats.documents_deleted += 1;
      }
    }
  }

  /* Batch all pending chunks across documents so ingestion makes few provider
     calls. If a batch fails, every document in that batch is marked failed
     and keeps its previous chunks until a later retry. */
  const pendingItems = [];
  for (const plan of plans) {
    for (const chunk of plan.pending) pendingItems.push({ plan, chunk });
  }
  const batchSize = Math.max(1, provider.config.batch_size);
  for (let i = 0; i < pendingItems.length; i += batchSize) {
    const batch = pendingItems.slice(i, i + batchSize);
    try {
      const vectors = await provider.embedDocuments(batch.map((item) => item.chunk.content));
      if (!Array.isArray(vectors) || vectors.length !== batch.length) {
        throw new Error('embedding provider returned the wrong number of vectors');
      }
      batch.forEach((item, idx) => { item.chunk.embedding = store.vectorToBlob(vectors[idx]); });
      stats.embeddings_created += vectors.length;
    } catch (err) {
      const affected = new Set(batch.map((item) => item.plan));
      for (const plan of affected) {
        if (!plan.failed) {
          plan.failed = true;
          plan.error = err.message;
        }
      }
      failures.push({ document_ids: Array.from(affected).map((p) => p.loaded.document_id), error: err.message });
    }
  }

  /* Store successful documents in one transaction each. Failed documents keep
     their old chunks so search never indexes half an update. */
  for (const plan of plans) {
    const doc = plan.loaded;
    if (plan.failed) {
      stats.documents_failed += 1;
      markDocumentFailed(doc, plan.error, plan.existing);
      stats.errors.push({ document_id: doc.document_id, error: plan.error });
      continue;
    }
    try {
      if (plan.chunks.some((chunk) => !chunk.embedding && chunk.embedding_model === modelInfo.model)) {
        throw new Error('missing embedding for a new chunk');
      }
      const save = db.transaction(() => {
        store.upsertDocumentMeta({
          document_id: doc.document_id,
          source_file: doc.source_file,
          title: doc.title,
          category: doc.category,
          version: doc.manifest_version,
          last_updated: doc.manifest_last_updated,
          content_hash: doc.content_hash,
          chunk_count: plan.chunks.length,
          status: 'indexed',
          error: '',
        });
        store.replaceDocumentChunks(plan.chunks, modelInfo.model);
      });
      save();
      stats.documents_indexed += 1;
      stats.chunks_generated += plan.chunks.length;
    } catch (err) {
      stats.documents_failed += 1;
      stats.errors.push({ document_id: doc.document_id, error: err.message });
      markDocumentFailed(doc, err.message, plan.existing);
    }
  }

  const counted = store.collectionStats();
  stats.duration_ms = Date.now() - started;
  stats.total_chunks_active = counted.chunks.active || 0;
  stats.total_documents = counted.docs.total || 0;
  stats.failed = failures.length;
  store.setCollectionMeta({
    embedding_model: modelInfo.model,
    embedding_dimensions: modelInfo.dimensions,
    manifest_version: String(manifest.version || ''),
  });
  const status = stats.documents_failed > 0 || failures.length > 0 ? 'degraded' : 'ready';
  const errorSummary = stats.errors.length
    ? stats.errors.slice(0, 3).map((e) => `${e.document_id}: ${e.error}`).join('; ')
    : '';
  store.updateCollectionStatus({ status, error: errorSummary, stats });
  logEvent('ingest_complete', {
    request_id: requestId,
    mode: stats.mode,
    embedding_model: modelInfo.model,
    embedding_dimensions: modelInfo.dimensions,
    documents_discovered: stats.documents_discovered,
    documents_indexed: stats.documents_indexed,
    documents_skipped: stats.documents_skipped,
    documents_failed: stats.documents_failed,
    documents_deleted: stats.documents_deleted,
    documents_ineligible: stats.documents_ineligible,
    chunks_generated: stats.chunks_generated,
    chunks_reused: stats.chunks_reused,
    embeddings_created: stats.embeddings_created,
    duration_ms: stats.duration_ms,
    status,
  });
  return stats;
}

function status() {
  const collection = store.ensureCollection();
  const counts = store.collectionStats();
  const provider = embeddings.provider();
  if (collection.embedding_model === provider.config.model &&
      Number(collection.embedding_dimensions) > 0) {
    provider.setExpectedDimensions(Number(collection.embedding_dimensions));
  }
  let stats = {};
  try { stats = JSON.parse(collection.stats || '{}'); } catch (e) { stats = {}; }
  return {
    enabled: process.env.RAG_ENABLED !== '0',
    collection: {
      embedding_model: collection.embedding_model,
      embedding_dimensions: collection.embedding_dimensions,
      manifest_version: collection.manifest_version,
      status: collection.status,
      last_ingested_at: collection.last_ingested_at,
      last_error: collection.last_error,
    },
    embedding_provider: provider.getModelInfo(),
    documents: counts.docs,
    chunks: counts.chunks,
    last_ingest: stats,
  };
}

module.exports = {
  ingest, status, loadDocument, resolveKnowledgePath, readManifest,
  KB_ROOT, MANIFEST_PATH, ragOptions,
};
