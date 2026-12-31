'use strict';

const { db } = require('../db');
const auth = require('../auth');
const data = require('../agent/tools/data');
const { thresholds } = require('./config');
const U = require('./util');
const exercise = require('./exercise');

function now() { return auth.iso(); }

function id(prefix) { return auth.newId(prefix); }

function levelRank(level) {
  const n = U.normalizeLevel(level);
  return n ? U.RANK[n] : null;
}

function collect(userId) {
  const uid = String(userId || '');
  const map = data.syncMap(uid);
  const level = data.getLevelInfo(uid, map);
  const time = data.getTimeInfo(map);
  const path = data.getPathInfo(map);
  const review = data.getReviewInfo(map);
  const plan = data.getPlanInfo(uid, map);
  const goal = data.getGoalInfo(uid, map);
  const sittings = db.prepare(`SELECT id, result_at, overall, status, result_json, study_plan_json, completed_at, updated_at
    FROM assessment_sittings WHERE user_id = ? AND status = 'done' ORDER BY COALESCE(completed_at, result_at, updated_at) DESC`)
    .all(uid);
  const exerciseResults = exercise.list(uid, { limit: 1000 });
  const parsedSittings = sittings.map((s) => {
    const r = U.safeJson(s.result_json, {}) || {};
    return {
      id: s.id,
      overall: s.overall || r.overall || r.level || null,
      assessed_at: s.result_at || s.completed_at || s.updated_at,
      skills: (r.skills && typeof r.skills === 'object') ? r.skills : null,
      study_plan: U.safeJson(s.study_plan_json, null),
    };
  });
  const latestSkillSource = parsedSittings.find((s) => s.skills) || null;
  const skills = level.skills || (latestSkillSource ? latestSkillSource.skills : null);
  return {
    user_id: uid,
    level: level,
    skills: skills,
    time: time,
    path: path,
    review: review,
    plan: plan,
    goal: goal,
    sittings: parsedSittings,
    assessment_count: parsedSittings.length,
    exercise_results: exerciseResults,
  };
}

function skillBand(skillValue) {
  if (!skillValue) return null;
  if (typeof skillValue === 'string') return U.normalizeLevel(skillValue);
  if (typeof skillValue === 'object') {
    return U.normalizeLevel(skillValue.band || skillValue.level || skillValue.cefr || skillValue.score);
  }
  return null;
}

function analyzeWeaknesses(collected, t) {
  const out = [];
  const level = collected.level && collected.level.level ? collected.level.level : null;
  const levelR = levelRank(level);
  const skills = collected.skills && typeof collected.skills === 'object' ? collected.skills : {};
  const skillEntries = Object.entries(skills).map(([name, value]) => [name, skillBand(value)]);
  // Assessment skill gaps (single observation -> emerging/low confidence, may be filtered by thresholds)
  for (const [name, band] of skillEntries) {
    if (!band || levelR == null) continue;
    const bandR = levelRank(band);
    if (bandR == null) continue;
    if (bandR < levelR) {
      out.push({
        area: name,
        skill: name + ' below overall level',
        evidence_count: collected.assessment_count || 1,
        distinct_days: 1,
        confidence: 'low',
        reason: `${name} band ${band} is below overall level ${level}.`,
        evidence: [{ type: 'assessment', skill: name, band, overall: level }],
        meets_threshold: (collected.assessment_count || 1) >= t.weaknessEmergingEvidence,
      });
    }
  }
  // Study routine consistency
  const time = collected.time || {};
  const trackedDays = Number(time.tracked_days) || 0;
  const activeDays = Number(time.active_days) || 0;
  if (trackedDays >= t.planMinTrackedDays) {
    if (activeDays < t.consistencyMinActiveDays) {
      out.push({
        area: 'study_routine',
        skill: 'consistent study days',
        evidence_count: trackedDays,
        distinct_days: activeDays,
        confidence: activeDays >= 2 ? 'medium' : 'low',
        reason: `Only ${activeDays} active study day(s) in ${trackedDays} tracked day(s).`,
        evidence: [{ type: 'study_time', tracked_days: trackedDays, active_days: activeDays }],
        meets_threshold: trackedDays >= t.weaknessMinEvidence && activeDays >= 1 && trackedDays >= t.weaknessMinDistinctDays,
      });
    }
  }
  // Workload realism
  const weeklyMinutes = Number(time.weekly_minutes) || 0;
  const goalMinutes = Number(collected.goal && collected.goal.minutes) || 10;
  const expectedWeekly = goalMinutes * 7;
  if (trackedDays >= t.planMinTrackedDays && expectedWeekly > 0) {
    const ratio = weeklyMinutes / expectedWeekly;
    if (ratio < 0.5) {
      out.push({
        area: 'study_plan',
        skill: 'workload completion',
        evidence_count: trackedDays,
        distinct_days: activeDays || 1,
        confidence: 'medium',
        reason: `Tracked ${weeklyMinutes} of ${expectedWeekly} planned weekly minutes (${Math.round(ratio * 100)}%).`,
        evidence: [{ type: 'study_time', weekly_minutes: weeklyMinutes, expected_weekly_minutes: expectedWeekly }],
        meets_threshold: trackedDays >= t.weaknessMinEvidence,
      });
    }
  }
  // Vocabulary review backlog
  const savedItems = Number(collected.review && collected.review.saved_items) || 0;
  if (savedItems >= t.vocabularyDueMin) {
    out.push({
      area: 'vocabulary',
      skill: 'review retention',
      evidence_count: savedItems,
      distinct_days: 1,
      confidence: 'medium',
      reason: `${savedItems} saved review items are due for revision.`,
      evidence: [{ type: 'review_items', count: savedItems }],
      meets_threshold: savedItems >= t.weaknessMinEvidence && 1 >= t.weaknessMinDistinctDays ? false : false,
    });
    // distinct days insufficient by default; mark not meeting threshold unless configured low
  }
  // Question-level exercise weaknesses
  try {
    const ex = exercise.analyzeWeaknesses(collected.exercise_results || [], t);
    for (const w of (ex.supported || [])) out.push(w);
  } catch (e) { /* ignore */ }
  // Filter to evidence-supported weaknesses
  const supported = out.filter((w) => {
    if (w.meets_threshold === false) return false;
    if (w.evidence_count < t.weaknessEmergingEvidence) return false;
    if (w.distinct_days < t.weaknessMinDistinctDays && w.confidence !== 'low') return false;
    return true;
  }).slice(0, t.maxWeaknesses);
  // Remove meets_threshold field from persisted records
  for (const w of supported) delete w.meets_threshold;
  return { all: out, supported };
}

function analyzeTrends(collected, t) {
  const trends = [];
  const time = collected.time || {};
  const days = Array.isArray(time.last_7_days) ? time.last_7_days : [];
  if (days.length >= t.trendMinPeriods) {
    const half = Math.floor(days.length / 2);
    const first = days.slice(0, half).reduce((n, d) => n + (Number(d.seconds) || 0), 0);
    const second = days.slice(half).reduce((n, d) => n + (Number(d.seconds) || 0), 0);
    const base = first || 1;
    const deltaPct = Math.round(((second - first) / base) * 100);
    let direction = 'flat';
    if (deltaPct >= t.trendTimeDeltaPct) direction = 'up';
    else if (deltaPct <= -t.trendTimeDeltaPct) direction = 'down';
    trends.push({
      metric: 'study_minutes',
      period: U.isoWeekKey(new Date()),
      value: Math.round((second) / 60),
      delta: deltaPct,
      direction,
    });
  }
  // Question-level topic trends
  try {
    const exTrends = exercise.analyzeTrends(collected.exercise_results || []);
    for (const tr of exTrends) trends.push(tr);
  } catch (e) { /* ignore */ }
  // Assessment level trend
  const sittings = collected.sittings || [];
  if (sittings.length >= 2) {
    const latest = levelRank(sittings[0].overall);
    const previous = levelRank(sittings[1].overall);
    if (latest != null && previous != null) {
      let direction = 'flat';
      if (latest > previous) direction = 'up';
      else if (latest < previous) direction = 'down';
      trends.push({
        metric: 'cefr_level',
        period: sittings[0].assessed_at ? String(sittings[0].assessed_at).slice(0, 10) : U.dayKey(new Date()),
        value: latest,
        delta: latest - previous,
        direction,
      });
    }
  }
  return trends;
}

function buildRecommendations(collected, weaknesses, t) {
  const recs = [];
  const level = collected.level && collected.level.level ? collected.level.level : null;
  // Weakness-driven
  for (const w of weaknesses) {
    if (w.area === 'study_routine') {
      recs.push({ type: 'adjust_schedule', title: 'Make the study schedule more realistic', reason: w.reason, action: 'review_goal' });
    } else if (w.area === 'study_plan') {
      recs.push({ type: 'reduce_workload', title: 'Reduce daily workload', reason: w.reason, action: 'optimize_plan' });
    } else if (w.area === 'vocabulary') {
      recs.push({ type: 'review_vocabulary', title: 'Review saved vocabulary', reason: w.reason, action: 'open_review' });
    } else {
      recs.push({ type: 'practice_skill', title: `Practice ${w.area}`, reason: w.reason, action: 'open_practice', skill: w.area });
    }
  }
  // Inactivity
  const time = collected.time || {};
  const days = Array.isArray(time.last_7_days) ? time.last_7_days : [];
  const lastActive = [...days].reverse().find((d) => (Number(d.seconds) || 0) >= 60);
  if (!lastActive) {
    const trackedDays = Number(time.tracked_days) || 0;
    if (trackedDays > 0) {
      recs.push({ type: 'resume_study', title: 'Resume your study routine', reason: 'No active study day recorded in the last 7 days.', action: 'open_home' });
    }
  }
  // Vocabulary review due
  const savedItems = Number(collected.review && collected.review.saved_items) || 0;
  if (savedItems > 0 && savedItems < t.vocabularyDueMin) {
    recs.push({ type: 'review_vocabulary', title: 'Review saved words', reason: `${savedItems} saved review item(s) available.`, action: 'open_review' });
  }
  // Skill practice from assessment gaps even if not persisted weakness
  const skills = collected.skills && typeof collected.skills === 'object' ? collected.skills : {};
  const levelR = levelRank(level);
  for (const [name, value] of Object.entries(skills)) {
    const band = skillBand(value);
    const bandR = levelRank(band);
    if (levelR != null && bandR != null && bandR < levelR) {
      recs.push({ type: 'practice_skill', title: `Practice ${name}`, reason: `${name} band ${band} is below overall level ${level}.`, action: 'open_practice', skill: name });
    }
  }
  // Dedupe by title
  const seen = new Set();
  const unique = [];
  for (const r of recs) {
    const key = r.type + '|' + r.title;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(r);
  }
  return unique.slice(0, t.maxRecommendations);
}

function optimizePlan(collected, weaknesses, recommendations, t) {
  const current = collected.plan || null;
  const goal = collected.goal || {};
  const time = collected.time || {};
  const weeklyMinutes = Number(time.weekly_minutes) || 0;
  const goalMinutes = Number(goal.minutes) || 10;
  const expectedWeekly = goalMinutes * 7;
  const changes = [];
  let proposedDaily = goalMinutes;
  if (expectedWeekly > 0 && weeklyMinutes < expectedWeekly * 0.5 && (Number(time.tracked_days) || 0) >= t.planMinTrackedDays) {
    proposedDaily = Math.max(5, Math.round(weeklyMinutes / 7) || 5);
    changes.push({ field: 'daily_minutes', from: goalMinutes, to: proposedDaily, reason: 'Tracked study time is far below the planned workload.' });
  }
  // Allocate more time to persistent weaknesses
  const persistent = weaknesses.filter((w) => w.confidence === 'medium' || w.confidence === 'high');
  if (persistent.length) {
    changes.push({ field: 'focus', to: persistent.map((w) => w.area), reason: 'Persistent weaknesses need more practice time.' });
  }
  // Reduce repetition in mastered areas: if no weaknesses in a skill, note
  if (weaknesses.length === 0 && current) {
    changes.push({ field: 'difficulty', to: 'increase', reason: 'No persistent weaknesses detected; learner may be ready for more challenge.' });
  }
  const proposedPlan = current ? JSON.parse(JSON.stringify(current)) : null;
  if (proposedPlan) {
    if (changes.some((c) => c.field === 'daily_minutes')) proposedPlan.daily_minutes = proposedDaily;
    if (changes.some((c) => c.field === 'focus')) proposedPlan.focus = persistent.map((w) => w.area);
  }
  const reason = changes.length ? changes.map((c) => c.reason).join(' ') : 'Current plan appears reasonable based on available data.';
  return {
    current: current,
    proposed: proposedPlan,
    changes: changes,
    reason: reason,
    requires_confirmation: true,
  };
}

function persist(userId, summary, weaknesses, trends, recommendations, optimization) {
  const uid = String(userId || '');
  const t = now();
  const tx = db.transaction(() => {
    db.prepare(`INSERT INTO learner_intelligence_summaries(user_id, level, summary_json, computed_at, updated_at)
      VALUES (?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET level=excluded.level, summary_json=excluded.summary_json, computed_at=excluded.computed_at, updated_at=excluded.updated_at`)
      .run(uid, summary.level, JSON.stringify(summary), t, t);
    // weaknesses: upsert active, mark missing as resolved? Keep simple: delete active then insert supported
    db.prepare('DELETE FROM learning_weaknesses WHERE user_id = ? AND status = ?').run(uid, 'active');
    for (const w of weaknesses) {
      db.prepare(`INSERT INTO learning_weaknesses(id, user_id, area, skill, evidence_count, distinct_days, confidence, status, reason, evidence_json, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id('wk'), uid, w.area, w.skill, w.evidence_count, w.distinct_days, w.confidence, 'active', w.reason, JSON.stringify(w.evidence), t);
    }
    // trends: append
    for (const tr of trends) {
      db.prepare(`INSERT INTO performance_trends(id, user_id, metric, period, value, delta, direction, computed_at)
        VALUES (?,?,?,?,?,?,?,?)`)
        .run(id('tr'), uid, tr.metric, tr.period, tr.value, tr.delta, tr.direction, t);
    }
    // recommendations: insert new proposed
    for (const r of recommendations) {
      db.prepare(`INSERT INTO learning_recommendations(id, user_id, recommendation_type, content_json, reason, status, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?)`)
        .run(id('rc'), uid, r.type, JSON.stringify(r), r.reason, 'proposed', t, t);
    }
    // optimization proposal: store if changes
    if (optimization && Array.isArray(optimization.changes) && optimization.changes.length) {
      const existing = db.prepare(`SELECT id FROM study_plan_versions WHERE user_id = ? AND status = 'proposed' ORDER BY created_at DESC LIMIT 1`).get(uid);
      if (!existing) {
        db.prepare(`INSERT INTO study_plan_versions(id, user_id, plan_json, reason, status, created_at)
          VALUES (?,?,?,?,?,?)`)
          .run(id('sp'), uid, JSON.stringify(optimization), optimization.reason, 'proposed', t);
      }
    }
  });
  tx();
}

function runAnalysis(userId) {
  const started = Date.now();
  const runId = id('ar');
  db.prepare(`INSERT INTO analysis_runs(id, user_id, run_type, status, started_at) VALUES (?,?,?,?,?)`)
    .run(runId, String(userId || ''), 'learner_intelligence', 'running', now());
  try {
    const t = thresholds();
    const collected = collect(userId);
    const w = analyzeWeaknesses(collected, t);
    const trends = analyzeTrends(collected, t);
    const recommendations = buildRecommendations(collected, w.supported, t);
    const optimization = optimizePlan(collected, w.supported, recommendations, t);
    const summary = {
      user_id: collected.user_id,
      level: collected.level && collected.level.level ? collected.level.level : null,
      assessment_count: collected.assessment_count,
      tracked_days: collected.time.tracked_days,
      active_days: collected.time.active_days,
      weekly_minutes: collected.time.weekly_minutes,
      total_minutes: collected.time.total_minutes,
      completed_lessons: collected.path && collected.path.available ? collected.path.completed_lessons : null,
      completed_levels: collected.path && collected.path.available ? collected.path.completed_levels : null,
      review_items: collected.review.saved_items,
      weaknesses: w.supported,
      weakness_candidates: w.all.filter((x) => !w.supported.includes(x)),
      trends: trends,
      recommendations: recommendations,
      optimization: optimization,
      generated_at: now(),
      insufficient_data: collected.assessment_count === 0 && (collected.time.tracked_days || 0) < 2,
    };
    persist(userId, summary, w.supported, trends, recommendations, optimization);
    db.prepare(`UPDATE analysis_runs SET status='completed', completed_at=?, duration_ms=? WHERE id=?`)
      .run(now(), Date.now() - started, runId);
    return summary;
  } catch (e) {
    db.prepare(`UPDATE analysis_runs SET status='failed', completed_at=?, duration_ms=?, error=? WHERE id=?`)
      .run(now(), Date.now() - started, String(e && e.message || e).slice(0, 500), runId);
    throw e;
  }
}

function latestSummary(userId) {
  const row = db.prepare('SELECT summary_json, computed_at FROM learner_intelligence_summaries WHERE user_id = ?').get(String(userId || ''));
  if (!row) return null;
  const summary = U.safeJson(row.summary_json, null);
  if (summary) summary.computed_at = row.computed_at;
  return summary;
}

function getWeaknesses(userId, status) {
  const sql = status
    ? 'SELECT * FROM learning_weaknesses WHERE user_id = ? AND status = ? ORDER BY updated_at DESC'
    : 'SELECT * FROM learning_weaknesses WHERE user_id = ? ORDER BY updated_at DESC';
  const rows = status
    ? db.prepare(sql).all(String(userId || ''), status)
    : db.prepare(sql).all(String(userId || ''));
  return rows.map((r) => ({
    id: r.id, area: r.area, skill: r.skill, evidence_count: r.evidence_count,
    distinct_days: r.distinct_days, confidence: r.confidence, status: r.status,
    reason: r.reason, evidence: U.safeJson(r.evidence_json, []), updated_at: r.updated_at,
  }));
}

function getTrends(userId, limit) {
  const rows = db.prepare('SELECT * FROM performance_trends WHERE user_id = ? ORDER BY computed_at DESC LIMIT ?')
    .all(String(userId || ''), Math.max(1, Math.min(100, Number(limit) || 20)));
  return rows.map((r) => ({
    id: r.id, metric: r.metric, period: r.period, value: r.value, delta: r.delta, direction: r.direction, computed_at: r.computed_at,
  }));
}

function getRecommendations(userId, status) {
  const sql = status
    ? 'SELECT * FROM learning_recommendations WHERE user_id = ? AND status = ? ORDER BY created_at DESC'
    : 'SELECT * FROM learning_recommendations WHERE user_id = ? ORDER BY created_at DESC';
  const rows = status
    ? db.prepare(sql).all(String(userId || ''), status)
    : db.prepare(sql).all(String(userId || ''));
  return rows.map((r) => Object.assign({ id: r.id, status: r.status, created_at: r.created_at }, U.safeJson(r.content_json, {})));
}

function getOptimization(userId) {
  const row = db.prepare(`SELECT * FROM study_plan_versions WHERE user_id = ? AND status IN ('proposed','applied') ORDER BY created_at DESC LIMIT 1`)
    .get(String(userId || ''));
  if (!row) return null;
  const data = U.safeJson(row.plan_json, null);
  return data ? Object.assign({ id: row.id, status: row.status, created_at: row.created_at }, data) : null;
}

function applyOptimization(userId, versionId, planData) {
  const uid = String(userId || '');
  const nowt = now();
  const tx = db.transaction(() => {
    // update study plan sync record
    const existing = db.prepare(`SELECT data, revision FROM sync_records WHERE user_id = ? AND collection = 'progress' AND record_id = 'fluentify.studyplan.v1'`).get(uid);
    const rev = existing ? Number(existing.revision || 0) + 1 : 1;
    const plan = planData || {};
    const dataStr = JSON.stringify({ value: JSON.stringify(plan) });
    db.prepare(`INSERT INTO sync_records(user_id, collection, record_id, data, client_updated_at, updated_at, revision, deleted)
      VALUES (?,?,?, ?,?,?,?,0)
      ON CONFLICT(user_id, collection, record_id) DO UPDATE SET data=excluded.data, client_updated_at=excluded.client_updated_at, updated_at=excluded.updated_at, revision=excluded.revision, deleted=0`)
      .run(uid, 'progress', 'fluentify.studyplan.v1', dataStr, nowt, nowt, rev);
    if (versionId) {
      db.prepare(`UPDATE study_plan_versions SET status='applied' WHERE id = ? AND user_id = ?`).run(versionId, uid);
    }
  });
  tx();
  return { applied: true, updated_at: nowt };
}

module.exports = {
  collect, runAnalysis, latestSummary, getWeaknesses, getTrends, getRecommendations,
  getOptimization, applyOptimization, analyzeWeaknesses, analyzeTrends, buildRecommendations, optimizePlan,
};
module.exports.thresholds = thresholds;