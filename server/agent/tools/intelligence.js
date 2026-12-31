'use strict';

const { db } = require('../../db');
const auth = require('../../auth');
const data = require('./data');
const engine = require('../../intelligence/engine');
const memory = require('../../intelligence/memory');
const proactive = require('../../intelligence/proactive');
const U = require('../../intelligence/util');

function toolErr(code, message) { const e = new Error(message); e.code = code; return e; }

function ensureSummary(userId) {
  let summary = engine.latestSummary(userId);
  if (!summary) {
    try { summary = engine.runAnalysis(userId); } catch (e) { summary = null; }
  }
  return summary;
}

function getLearningWeaknesses(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const summary = ensureSummary(user.id);
  const dbWeaknesses = engine.getWeaknesses(user.id);
  return {
    available: true,
    summary: summary ? { level: summary.level, generated_at: summary.generated_at, insufficient_data: summary.insufficient_data } : null,
    weaknesses: dbWeaknesses,
    count: dbWeaknesses.length,
  };
}

function getLearningTrends(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const trends = engine.getTrends(user.id, (args && args.limit) || 20);
  return { available: trends.length > 0, trends, count: trends.length };
}

function getLearningRecommendations(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const recs = engine.getRecommendations(user.id, args && args.status ? args.status : null);
  return { available: recs.length > 0, recommendations: recs, count: recs.length };
}

function getLearnerMemory(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const category = args && args.category ? String(args.category) : null;
  const key = args && args.key ? String(args.key) : null;
  if (category && key) {
    const item = memory.get(user.id, category, key);
    return { available: !!item, item };
  }
  const items = memory.list(user.id, category);
  return { available: items.length > 0, items, count: items.length };
}

function executeUpdateLearnerMemory(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const category = String((args && args.category) || 'context');
  const key = String((args && args.key) || '');
  if (!key) throw toolErr('invalid_arguments', 'key is required.');
  const item = memory.set(user.id, category, key, args && args.value, args && args.source ? args.source : 'agent', args && args.confidence);
  return { updated: true, verified: true, item };
}

function executeDeleteLearnerMemory(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const category = String((args && args.category) || '');
  const key = String((args && args.key) || '');
  if (category && key) {
    const out = memory.remove(user.id, category, key);
    return { deleted: out.deleted };
  }
  if (args && args.id) {
    const out = memory.removeById(user.id, args.id);
    return { deleted: out.deleted };
  }
  throw toolErr('invalid_arguments', 'category and key, or id, are required.');
}

function getStudyPlanOptimization(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const opt = engine.getOptimization(user.id);
  const summary = engine.latestSummary(user.id);
  if (!opt && summary && summary.optimization) {
    return { available: true, optimization: summary.optimization };
  }
  return { available: !!opt, optimization: opt };
}

function executeApplyStudyPlanOptimization(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const versionId = args && args.version_id ? String(args.version_id) : null;
  const plan = args && args.plan ? args.plan : null;
  const result = engine.applyOptimization(user.id, versionId, plan);
  return { updated: true, verified: true, result };
}

function getProactiveSuggestions(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const events = proactive.listEvents(user.id, args && args.status ? args.status : null);
  return { available: events.length > 0, events, count: events.length };
}

function getNotificationPreferences(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  return { available: true, preferences: proactive.getPreferences(user.id) };
}

function executeUpdateNotificationPreferences(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const patch = {};
  if (args && typeof args.enabled === 'boolean') patch.enabled = args.enabled;
  if (args && args.quiet_hours_start) patch.quiet_hours_start = args.quiet_hours_start;
  if (args && args.quiet_hours_end) patch.quiet_hours_end = args.quiet_hours_end;
  if (args && args.max_per_week != null) patch.max_per_week = args.max_per_week;
  if (args && args.cooldown_hours != null) patch.cooldown_hours = args.cooldown_hours;
  const prefs = proactive.setPreferences(user.id, patch);
  return { updated: true, verified: true, preferences: prefs };
}

function runLearningAnalysis(args, ctx) {
  const user = ctx.user;
  if (!user) throw toolErr('auth_required', 'Please sign in.');
  const summary = engine.runAnalysis(user.id);
  proactive.generateEvents(user.id, summary);
  return { analyzed: true, summary: { generated_at: summary.generated_at, weaknesses: summary.weaknesses.length, recommendations: summary.recommendations.length } };
}

module.exports = {
  getLearningWeaknesses, getLearningTrends, getLearningRecommendations,
  getLearnerMemory, executeUpdateLearnerMemory, executeDeleteLearnerMemory,
  getStudyPlanOptimization, executeApplyStudyPlanOptimization,
  getProactiveSuggestions, getNotificationPreferences, executeUpdateNotificationPreferences,
  runLearningAnalysis,
};