'use strict';

/* Evaluate retrieval against the Persian/English RAG dataset.
   Usage:
     node scripts/eval-rag.js
     node scripts/eval-rag.js --answers   (also calls the existing AI tutor)
   Requires an indexed test database, for example:
     FLUENTIFY_DB=/tmp/fluentify-rag-test.db node scripts/eval-rag.js
*/

const fs = require('fs');
const path = require('path');
const rag = require('../server/rag');
const ai = require('../server/ai');

const DATASET = path.join(__dirname, '..', 'fluentify-ai', 'eval', 'rag-eval.json');

function pct(n) { return Math.round(n * 1000) / 10; }
function avg(list) {
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
}

async function main() {
  const withAnswers = process.argv.includes('--answers');
  const onlyIndex = process.argv.indexOf('--only');
  const only = onlyIndex >= 0 ? new Set(String(process.argv[onlyIndex + 1] || '').split(',').filter(Boolean)) : null;
  const data = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
  const k = Number(process.env.RAG_EVAL_K || data.k) || 6;
  const cases = only ? data.cases.filter((c) => only.has(c.id)) : data.cases;
  const rows = [];
  const latencies = [];
  const recalls = [];
  const precisions = [];
  const mrrs = [];
  let grounded = 0;
  let groundedTested = 0;
  let unsupported = 0;

  for (const test of cases) {
    const result = await rag.search(test.question, { topK: k });
    const docs = result.results.map((r) => r.document_id);
    const uniqueDocs = Array.from(new Set(docs));
    const expected = test.expected_documents || [];
    const uniqueExpected = Array.from(new Set(expected));
    latencies.push(result.timings.total_ms || 0);
    let recall = 1;
    let precision = 1;
    let mrr = 1;
    let statusOk = true;
    if (test.expect_no_context) {
      statusOk = result.status === 'insufficient' || result.status === 'unavailable' || docs.length === 0;
      recall = statusOk ? 1 : 0;
      precision = docs.length === 0 ? 1 : 0;
      mrr = docs.length === 0 ? 1 : 0;
    } else {
      const hits = uniqueExpected.filter((d) => uniqueDocs.slice(0, k).includes(d));
      recall = uniqueExpected.length ? hits.length / uniqueExpected.length : 1;
      precision = docs.length ? hits.length / docs.length : 0;
      const firstRank = docs.findIndex((d) => uniqueExpected.includes(d));
      mrr = firstRank >= 0 ? 1 / (firstRank + 1) : 0;
    }
    recalls.push(recall);
    precisions.push(precision);
    mrrs.push(mrr);

    let answerSummary = null;
    if (withAnswers && process.env.RAG_EVAL_SKIP_ANSWERS !== '1') {
      groundedTested += 1;
      let answer = '';
      try {
        if (test.expect_no_context || result.status !== 'ok' || !result.context) {
          answer = rag.fallbackReply(result.status);
        } else {
          const aiResult = await ai.tutor(test.question, {}, { rag: result, appQuestion: true });
          answer = aiResult.reply;
        }
      } catch (err) {
        answer = 'ERROR: ' + err.message;
      }
      const lower = answer.toLowerCase();
      const required = (test.must_contain || []).filter((word) => !lower.includes(String(word).toLowerCase()));
      const forbidden = (test.must_not_contain || []).filter((word) => lower.includes(String(word).toLowerCase()));
      const pass = required.length === 0 && forbidden.length === 0 && !answer.startsWith('ERROR:');
      if (pass) grounded += 1;
      if (forbidden.length) unsupported += 1;
      answerSummary = { pass, missing: required, forbidden, answer: answer.slice(0, 500) };
    }

    rows.push({
      id: test.id,
      category: test.category,
      language: test.language,
      status: result.status,
      expected: expected,
      retrieved: uniqueDocs,
      context_tokens: result.context_tokens,
      latency_ms: result.timings.total_ms,
      recall_at_k: Number(recall.toFixed(3)),
      precision_at_k: Number(precision.toFixed(3)),
      reciprocal_rank: Number(mrr.toFixed(3)),
      status_ok: statusOk,
      answer: answerSummary,
    });
  }

  const summary = {
    dataset: data.name,
    k,
    cases: rows.length,
    mean_recall_at_k: Number(avg(recalls).toFixed(3)),
    mean_precision_at_k: Number(avg(precisions).toFixed(3)),
    mrr: Number(avg(mrrs).toFixed(3)),
    filtered_insufficient: rows.filter((r) => r.status === 'insufficient').length,
    avg_retrieval_latency_ms: Math.round(avg(latencies)),
    max_retrieval_latency_ms: Math.round(Math.max(...latencies)),
    avg_context_tokens: Math.round(avg(rows.map((r) => r.context_tokens || 0))),
    retrieval_pass_rate_pct: pct(rows.filter((r) => r.recall_at_k > 0 && r.status_ok).length / rows.length),
  };
  if (withAnswers) {
    summary.grounded_answers = { tested: groundedTested, passed: grounded, accuracy_pct: groundedTested ? pct(grounded / groundedTested) : 0 };
    summary.unsupported_claim_rate_pct = groundedTested ? pct(unsupported / groundedTested) : 0;
  }
  console.log(JSON.stringify({ summary, cases: rows }, null, 2));
}

main().catch((err) => {
  console.error('RAG evaluation failed:', err.message);
  process.exit(1);
});
