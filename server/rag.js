'use strict';

/* Public entry points for the Fluentify RAG system. */

const ingestModule = require('./rag/ingest');
const query = require('./rag/query');
const store = require('./rag/store');
const embeddings = require('./rag/embeddings');
const text = require('./rag/text');
const { newRequestId, logEvent } = require('./rag/log');

const FALLBACK_INSUFFICIENT = 'I do not have enough verified Fluentify documentation to answer that. I will not guess about features, pages, or access. Please ask about a specific section or feature. / اطلاعات معتبر کافی در مستندات برنامه برای این پرسش ندارم و حدس نمی‌زنم. لطفا نام بخش یا قابلیت مشخصی را بپرس.';
const FALLBACK_UNAVAILABLE = 'I cannot verify that Fluentify information right now because the knowledge lookup is unavailable. Please try again in a moment. / همین حالا نمی‌توانم اطلاعات برنامه را بررسی کنم؛ بخش جست‌وجوی دانش در دسترس نیست. لطفا کمی بعد دوباره بپرس.';

function fallbackReply(status) {
  return status === 'disabled' || status === 'unavailable' ? FALLBACK_UNAVAILABLE : FALLBACK_INSUFFICIENT;
}

async function ingest(options = {}) {
  return ingestModule.ingest(options);
}

async function reindex(options = {}) {
  return ingestModule.ingest({ ...options, force: true, mode: 'full' });
}

async function ingestDocument(documentId, options = {}) {
  const id = String(documentId || '').trim();
  if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error('invalid document id');
  return ingestModule.ingest({ ...options, documentIds: [id] });
}

function deleteDocument(documentId) {
  const id = String(documentId || '').trim();
  if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error('invalid document id');
  store.deleteDocument(id);
  logEvent('document_deleted', { document_id: id });
  return { deleted: true, document_id: id };
}

async function search(rawQuery, options = {}) {
  return query.retrieve(rawQuery, options);
}

async function autoSync() {
  if (process.env.RAG_ENABLED === '0' || process.env.RAG_AUTO_INGEST === '0') return null;
  try {
    return await ingest({});
  } catch (err) {
    logEvent('auto_ingest_failed', { error: String(err.message || err).slice(0, 300) });
    return null;
  }
}

module.exports = {
  ingest, reindex, ingestDocument, deleteDocument, search, autoSync,
  status: ingestModule.status,
  retrieve: query.retrieve,
  hybridSearch: query.hybridSearch,
  semanticSearch: query.semanticSearch,
  keywordSearch: query.keywordSearch,
  filterResults: query.filterResults,
  buildContext: query.buildContext,
  normalizeQuery: text.normalizeQuery,
  looksLikeAppQuestion: text.looksLikeAppQuestion,
  embeddings, store, query,
  newRequestId,
  fallbackReply,
  FALLBACK_INSUFFICIENT,
  FALLBACK_UNAVAILABLE,
  logEvent,
};
