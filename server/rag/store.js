'use strict';

/* SQLite storage for the RAG index. Vectors are stored as normalized Float32
   blobs. SQLite was already the Fluentify database; no extra service is
   needed. FTS5 provides keyword search and unicode61 handles Persian tokens. */

const { db } = require('../db');
const { tokenizeSearch } = require('./text');

const COLLECTION_ID = 1;
const EMBEDDING_BYTES = 4;

function vectorToBlob(vec) {
  const arr = vec instanceof Float32Array ? vec : Float32Array.from(vec);
  return Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
}

function blobToVector(blob) {
  if (!blob) return null;
  const buf = Buffer.isBuffer(blob) ? blob : Buffer.from(blob);
  if (!buf.length || buf.length % EMBEDDING_BYTES !== 0) return null;
  const arr = new Float32Array(buf.buffer, buf.byteOffset, buf.length / EMBEDDING_BYTES);
  return arr;
}

function ensureCollection() {
  db.prepare('INSERT OR IGNORE INTO knowledge_collections(id) VALUES (?)').run(COLLECTION_ID);
  return getCollection();
}

function getCollection() {
  return db.prepare('SELECT * FROM knowledge_collections WHERE id = ?').get(COLLECTION_ID) || null;
}

function setCollectionMeta({ embedding_model, embedding_dimensions, manifest_version }) {
  ensureCollection();
  db.prepare(`UPDATE knowledge_collections
    SET embedding_model = ?, embedding_dimensions = ?, manifest_version = ?, updated_at = ?
    WHERE id = ?`).run(
    String(embedding_model || ''), Number(embedding_dimensions) || 0,
    String(manifest_version || ''), new Date().toISOString(), COLLECTION_ID);
}

function collectionStats() {
  const docs = db.prepare(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN status = 'indexed' THEN 1 ELSE 0 END) AS indexed,
    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
    SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) AS skipped
    FROM knowledge_documents`).get();
  const chunks = db.prepare(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active,
    COUNT(DISTINCT content_hash) AS unique_hashes,
    COUNT(DISTINCT document_id) AS documents
    FROM knowledge_chunks`).get();
  return { docs, chunks };
}

function updateCollectionStatus({ status, error = '', stats = null }) {
  ensureCollection();
  const now = new Date().toISOString();
  if (stats) {
    db.prepare(`UPDATE knowledge_collections SET status = ?, last_error = ?, stats = ?,
      last_ingested_at = ?, updated_at = ? WHERE id = ?`)
      .run(status, String(error || '').slice(0, 500), JSON.stringify(stats), now, now, COLLECTION_ID);
  } else {
    db.prepare(`UPDATE knowledge_collections SET status = ?, last_error = ?, updated_at = ? WHERE id = ?`)
      .run(status, String(error || '').slice(0, 500), now, COLLECTION_ID);
  }
}

function documentRows() {
  const map = new Map();
  for (const row of db.prepare('SELECT * FROM knowledge_documents').all()) map.set(row.document_id, row);
  return map;
}

function chunksForDocument(documentId) {
  return db.prepare('SELECT * FROM knowledge_chunks WHERE document_id = ?').all(documentId);
}

function oldEmbeddingsForDocument(documentId, embeddingModel) {
  const map = new Map();
  const rows = db.prepare(`SELECT content_hash, embedding FROM knowledge_chunks
    WHERE document_id = ? AND embedding_model = ? AND embedding IS NOT NULL`).all(documentId, embeddingModel);
  for (const row of rows) map.set(row.content_hash, row.embedding);
  return map;
}

function deleteFtsForDocument(documentId) {
  db.prepare(`DELETE FROM knowledge_fts WHERE chunk_rowid IN
    (SELECT id FROM knowledge_chunks WHERE document_id = ?)`).run(documentId);
}

function deleteDocumentIndex(documentId) {
  deleteFtsForDocument(documentId);
  db.prepare('DELETE FROM knowledge_chunks WHERE document_id = ?').run(documentId);
}

function deleteDocument(documentId) {
  deleteDocumentIndex(documentId);
  db.prepare('DELETE FROM knowledge_documents WHERE document_id = ?').run(documentId);
}

function deleteAllIndex() {
  db.prepare('DELETE FROM knowledge_fts').run();
  db.prepare('DELETE FROM knowledge_chunks').run();
  db.prepare('DELETE FROM knowledge_documents').run();
}

function upsertDocumentMeta(doc) {
  db.prepare(`INSERT INTO knowledge_documents(document_id, source_file, title, category, version,
    last_updated, content_hash, chunk_count, status, error, indexed_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(document_id) DO UPDATE SET
      source_file=excluded.source_file, title=excluded.title, category=excluded.category,
      version=excluded.version, last_updated=excluded.last_updated,
      content_hash=excluded.content_hash, chunk_count=excluded.chunk_count,
      status=excluded.status, error=excluded.error, indexed_at=excluded.indexed_at`).run(
    doc.document_id, doc.source_file, doc.title || '', doc.category || '',
    doc.version || '', doc.last_updated || '', doc.content_hash, Number(doc.chunk_count) || 0,
    doc.status || 'indexed', String(doc.error || '').slice(0, 500), new Date().toISOString());
}

function insertChunkRow(chunk) {
  const now = new Date().toISOString();
  const info = db.prepare(`INSERT INTO knowledge_chunks(
    document_id, chunk_id, title, category, feature_id, implementation_status, source_file,
    section_title, content, language, version, last_updated, metadata, content_hash,
    embedding_model, embedding, active, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)
    ON CONFLICT(document_id, chunk_id) DO UPDATE SET
      title=excluded.title, category=excluded.category, feature_id=excluded.feature_id,
      implementation_status=excluded.implementation_status, source_file=excluded.source_file,
      section_title=excluded.section_title, content=excluded.content, language=excluded.language,
      version=excluded.version, last_updated=excluded.last_updated, metadata=excluded.metadata,
      content_hash=excluded.content_hash, embedding_model=excluded.embedding_model,
      embedding=excluded.embedding, active=1, updated_at=excluded.updated_at`).run(
    chunk.document_id, chunk.chunk_id, chunk.title || '', chunk.category || '',
    chunk.feature_id || '', chunk.implementation_status == null ? null : chunk.implementation_status,
    chunk.source_file || '', chunk.section_title || '', chunk.content, chunk.language || 'en',
    chunk.version || '', chunk.last_updated || '', JSON.stringify(chunk.metadata || {}),
    chunk.content_hash, chunk.embedding_model || '', chunk.embedding || null, now, now);
  let rowid = info.lastInsertRowid;
  if (!info.changes || info.changes === 0) {
    const row = db.prepare('SELECT id FROM knowledge_chunks WHERE document_id = ? AND chunk_id = ?')
      .get(chunk.document_id, chunk.chunk_id);
    rowid = row && row.id;
  }
  if (rowid) {
    db.prepare(`INSERT INTO knowledge_fts(chunk_rowid, title, section_title, content, feature_id, category, status)
      VALUES (?,?,?,?,?,?,?)`).run(
      rowid,
      tokenizeSearch(chunk.title || '').join(' '),
      tokenizeSearch(chunk.section_title || '').join(' '),
      tokenizeSearch(chunk.content || '').join(' '),
      tokenizeSearch(chunk.feature_id || '').join(' '),
      tokenizeSearch(chunk.category || '').join(' '),
      tokenizeSearch(chunk.implementation_status || '').join(' '));
  }
}

function replaceDocumentChunks(chunks, embeddingModel) {
  const docId = chunks[0].document_id;
  deleteDocumentIndex(docId);
  for (const chunk of chunks) insertChunkRow(chunk);
}

function activeChunksForSearch(filters = {}) {
  const where = ['active = 1'];
  const args = [];
  if (filters.document_id) { where.push('document_id = ?'); args.push(String(filters.document_id)); }
  if (filters.category) { where.push('category = ?'); args.push(String(filters.category)); }
  if (filters.feature_id) { where.push('feature_id LIKE ?'); args.push(`%${String(filters.feature_id)}%`); }
  if (filters.implementation_status) {
    where.push('implementation_status = ?');
    args.push(String(filters.implementation_status));
  }
  if (filters.embedding_model) {
    where.push('embedding_model = ?');
    args.push(String(filters.embedding_model));
  }
  return db.prepare(`SELECT * FROM knowledge_chunks WHERE ${where.join(' AND ')}`).all(...args);
}

function parseRow(row) {
  if (!row) return null;
  let metadata = {};
  try { metadata = JSON.parse(row.metadata || '{}'); } catch (e) { metadata = {}; }
  return {
    id: row.id,
    document_id: row.document_id,
    chunk_id: row.chunk_id,
    title: row.title,
    category: row.category,
    feature_id: row.feature_id,
    implementation_status: row.implementation_status,
    source_file: row.source_file,
    section_title: row.section_title,
    content: row.content,
    language: row.language,
    version: row.version,
    last_updated: row.last_updated,
    metadata,
    content_hash: row.content_hash,
    embedding_model: row.embedding_model,
  };
}

module.exports = {
  COLLECTION_ID,
  vectorToBlob, blobToVector,
  ensureCollection, getCollection, setCollectionMeta, collectionStats, updateCollectionStatus,
  documentRows, chunksForDocument, oldEmbeddingsForDocument,
  deleteFtsForDocument, deleteDocumentIndex, deleteDocument, deleteAllIndex,
  upsertDocumentMeta, replaceDocumentChunks, activeChunksForSearch, parseRow,
};
