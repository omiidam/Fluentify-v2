'use strict';

const { db } = require('../db');
const auth = require('../auth');
const U = require('./util');

function now() { return auth.iso(); }
function id(p) { return auth.newId(p); }

function normalizeCorrect(value) {
  if (value === true) return 1;
  if (value === false) return 0;
  const n = Number(value);
  return n === 1 ? 1 : 0;
}

function record(userId, payload) {
  const uid = String(userId || '');
  const p = payload || {};
  const rid = String(p.id || p.attempt_id || id('eq'));
  const exerciseId = String(p.exercise_id || p.exerciseId || '').slice(0, 120);
  const questionId = String(p.question_id || p.questionId || '').slice(0, 120);
  const topic = String(p.topic || '').slice(0, 120);
  const skill = String(p.skill || p.category || '').slice(0, 80);
  const answer = String(p.submitted_answer == null ? (p.answer == null ? '' : p.answer) : p.submitted_answer).slice(0, 2000);
  const correct = normalizeCorrect(p.correct);
  const difficulty = String(p.difficulty || '').slice(0, 40);
  const evaluation = (p.evaluation && typeof p.evaluation === 'object') ? p.evaluation : (p.result && typeof p.result === 'object' ? p.result : {});
  const createdAt = p.created_at || p.at || now();
  db.prepare(`INSERT OR IGNORE INTO exercise_question_results
    (id, user_id, exercise_id, question_id, topic, skill, submitted_answer, correct, difficulty, evaluation_json, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(rid, uid, exerciseId, questionId, topic, skill, answer, correct, difficulty, JSON.stringify(evaluation), createdAt);
  return { id: rid, recorded: true };
}

function recordMany(userId, items) {
  const list = Array.isArray(items) ? items : [];
  const out = [];
  for (const item of list) out.push(record(userId, item));
  return { recorded: out.length, items: out };
}

function list(userId, filters) {
  const uid = String(userId || '');
  const f = filters || {};
  const params = [uid];
  let sql = 'SELECT * FROM exercise_question_results WHERE user_id = ?';
  if (f.skill) { sql += ' AND skill = ?'; params.push(String(f.skill)); }
  if (f.topic) { sql += ' AND topic = ?'; params.push(String(f.topic)); }
  if (f.correct !== undefined && f.correct !== null) { sql += ' AND correct = ?'; params.push(f.correct ? 1 : 0); }
  sql += ' ORDER BY created_at DESC';
  const limit = Math.max(1, Math.min(5000, Number(f.limit) || 500));
  sql += ' LIMIT ?';
  params.push(limit);
  const rows = db.prepare(sql).all(...params);
  return rows.map((r) => ({
    id: r.id, exercise_id: r.exercise_id, question_id: r.question_id,
    topic: r.topic, skill: r.skill, submitted_answer: r.submitted_answer,
    correct: !!r.correct, difficulty: r.difficulty,
    evaluation: U.safeJson(r.evaluation_json, {}), created_at: r.created_at,
  }));
}

function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

function analyzeWeaknesses(results, t) {
  const cfg = t || {};
  const minEvidence = Number(cfg.weaknessEmergingEvidence || 2);
  const minDistinctDays = Number(cfg.weaknessMinDistinctDays || 2);
  const out = [];
  const bySkillTopic = groupBy(results || [], (r) => `${r.skill || 'unknown'}::${r.topic || ''}`);
  for (const [key, items] of bySkillTopic) {
    const [skill, topic] = key.split('::');
    const total = items.length;
    const incorrect = items.filter((r) => !r.correct).length;
    const days = new Set(items.map((r) => String(r.created_at || '').slice(0, 10))).size;
    if (total < minEvidence) continue;
    if (incorrect < minEvidence) continue;
    const accuracy = total ? (total - incorrect) / total : 0;
    if (accuracy > 0.75) continue;
    const confidence = incorrect >= Number(cfg.weaknessHighConfidenceEvidence || 5) ? 'high'
      : (incorrect >= Number(cfg.weaknessMinEvidence || 3) && days >= minDistinctDays) ? 'medium' : 'low';
    out.push({
      area: skill || 'exercise',
      skill: `${skill}${topic ? ': ' + topic : ''}`.trim(),
      evidence_count: total,
      incorrect_count: incorrect,
      distinct_days: days,
      confidence,
      reason: `${incorrect} of ${total} recent ${skill} answers were incorrect${topic ? ' (' + topic + ')' : ''}.`,
      evidence: items.slice(-5).map((r) => ({ type: 'exercise_question', question_id: r.question_id, correct: r.correct, created_at: r.created_at })),
      meets_threshold: incorrect >= minEvidence,
      topic,
    });
  }
  // Vocabulary recognition vs contextual usage
  const vocabItems = (results || []).filter((r) => String(r.skill || '').toLowerCase().includes('vocab'));
  const recognition = vocabItems.filter((r) => String(r.skill || '').toLowerCase().includes('recogn'));
  const usage = vocabItems.filter((r) => String(r.skill || '').toLowerCase().includes('usage') || String(r.skill || '').toLowerCase().includes('context'));
  if (recognition.length >= minEvidence && usage.length >= minEvidence) {
    const recAcc = recognition.filter((r) => r.correct).length / recognition.length;
    const useAcc = usage.filter((r) => r.correct).length / usage.length;
    if (recAcc - useAcc >= 0.25) {
      out.push({
        area: 'vocabulary',
        skill: 'vocabulary contextual usage',
        evidence_count: usage.length,
        incorrect_count: usage.filter((r) => !r.correct).length,
        distinct_days: new Set(usage.map((r) => String(r.created_at || '').slice(0, 10))).size,
        confidence: 'medium',
        reason: `Vocabulary recognition accuracy is ${Math.round(recAcc * 100)}% but contextual usage accuracy is ${Math.round(useAcc * 100)}%.`,
        evidence: usage.slice(-5).map((r) => ({ type: 'exercise_question', question_id: r.question_id, correct: r.correct })),
        meets_threshold: true,
        topic: 'contextual usage',
      });
    }
  }
  // Improvement / deterioration by topic
  const byTopic = groupBy(results || [], (r) => r.topic || r.skill || 'unknown');
  for (const [topic, items] of byTopic) {
    if (items.length < Math.max(4, minEvidence * 2)) continue;
    const sorted = items.slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const half = Math.floor(sorted.length / 2);
    const firstAcc = sorted.slice(0, half).filter((r) => r.correct).length / Math.max(1, half);
    const secondAcc = sorted.slice(half).filter((r) => r.correct).length / Math.max(1, sorted.length - half);
    const delta = secondAcc - firstAcc;
    if (delta <= -0.2) {
      out.push({
        area: sorted[0] && sorted[0].skill ? sorted[0].skill : 'exercise',
        skill: `declining performance: ${topic}`,
        evidence_count: items.length,
        incorrect_count: items.filter((r) => !r.correct).length,
        distinct_days: new Set(items.map((r) => String(r.created_at || '').slice(0, 10))).size,
        confidence: 'medium',
        reason: `Accuracy for ${topic} fell from ${Math.round(firstAcc * 100)}% to ${Math.round(secondAcc * 100)}%.`,
        evidence: sorted.slice(-5).map((r) => ({ type: 'exercise_question', question_id: r.question_id, correct: r.correct, created_at: r.created_at })),
        meets_threshold: true,
        topic,
      });
    }
  }
  const supported = out.filter((w) => w.meets_threshold !== false).map((w) => {
    const copy = Object.assign({}, w);
    delete copy.meets_threshold;
    return copy;
  }).slice(0, Number(cfg.maxWeaknesses || 8));
  return { all: out, supported };
}

function analyzeTrends(results) {
  const trends = [];
  const byTopic = groupBy(results || [], (r) => r.topic || r.skill || 'unknown');
  for (const [topic, items] of byTopic) {
    if (items.length < 4) continue;
    const sorted = items.slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const half = Math.floor(sorted.length / 2);
    const firstAcc = sorted.slice(0, half).filter((r) => r.correct).length / Math.max(1, half);
    const secondAcc = sorted.slice(half).filter((r) => r.correct).length / Math.max(1, sorted.length - half);
    const delta = Math.round((secondAcc - firstAcc) * 100);
    let direction = 'flat';
    if (delta >= 15) direction = 'up';
    else if (delta <= -15) direction = 'down';
    trends.push({
      metric: 'topic_accuracy',
      period: topic,
      value: Math.round(secondAcc * 100),
      delta,
      direction,
    });
  }
  return trends;
}

module.exports = { record, recordMany, list, analyzeWeaknesses, analyzeTrends };