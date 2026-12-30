'use strict';

/* CLI for the Fluentify RAG index.
   Usage:
     node scripts/rag-ingest.js              incremental ingest
     node scripts/rag-ingest.js --force      full rebuild
     node scripts/rag-ingest.js --status     show index status
     node scripts/rag-ingest.js --search "question"
     node scripts/rag-ingest.js --doc <id>   update one document
     node scripts/rag-ingest.js --delete <id>
*/

const rag = require('../server/rag');

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--status')) {
    console.log(JSON.stringify(rag.status(), null, 2));
    return;
  }
  if (args.includes('--delete')) {
    const id = argValue('--delete');
    if (!id) throw new Error('--delete needs a document id');
    console.log(JSON.stringify(rag.deleteDocument(id), null, 2));
    return;
  }
  if (args.includes('--search')) {
    const q = argValue('--search');
    if (!q) throw new Error('--search needs a question');
    const result = await rag.search(q, { topK: argValue('--top') ? Number(argValue('--top')) : undefined });
    console.log(JSON.stringify({
      status: result.status,
      query: result.query,
      timings: result.timings,
      context_tokens: result.context_tokens,
      results: result.results.map((r) => ({
        document_id: r.document_id,
        chunk_id: r.chunk_id,
        title: r.title,
        section_title: r.section_title,
        implementation_status: r.implementation_status,
        scores: r.scores,
      })),
      context: result.context,
    }, null, 2));
    return;
  }
  if (args.includes('--doc')) {
    const id = argValue('--doc');
    if (!id) throw new Error('--doc needs a document id');
    const result = await rag.ingestDocument(id);
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  const force = args.includes('--force');
  const result = await rag.ingest({ force, mode: force ? 'full' : 'incremental' });
  console.log(JSON.stringify({ result, status: rag.status() }, null, 2));
}

main().catch((err) => {
  console.error('RAG script failed:', err.message);
  process.exit(1);
});
