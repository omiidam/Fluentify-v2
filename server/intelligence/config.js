'use strict';

/* Phase 4 deterministic intelligence thresholds.
   Every value can be overridden with an environment variable so evidence
   requirements and confidence levels are configurable without code edits. */

function envNumber(name, fallback, min, max) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  if (min !== undefined && n < min) return fallback;
  if (max !== undefined && n > max) return fallback;
  return Math.round(n);
}

function thresholds(overrides = {}) {
  const base = {
    /* weakness evidence */
    weaknessMinEvidence: envNumber('INTELLIGENCE_WEAKNESS_MIN_EVIDENCE', 3, 2, 50),
    weaknessEmergingEvidence: envNumber('INTELLIGENCE_WEAKNESS_EMERGING_EVIDENCE', 2, 1, 50),
    weaknessMinDistinctDays: envNumber('INTELLIGENCE_WEAKNESS_MIN_DISTINCT_DAYS', 2, 1, 30),
    weaknessHighConfidenceEvidence: envNumber('INTELLIGENCE_WEAKNESS_HIGH_CONFIDENCE', 5, 2, 100),
    assessmentMinQuestions: envNumber('INTELLIGENCE_ASSESSMENT_MIN_QUESTIONS', 3, 1, 100),
    assessmentLowShare: envNumber('INTELLIGENCE_ASSESSMENT_LOW_SHARE', 55, 0, 100),
    assessmentHighShare: envNumber('INTELLIGENCE_ASSESSMENT_HIGH_SHARE', 80, 0, 100),
    /* vocabulary / grammar */
    vocabMinRecognizedForUsage: envNumber('INTELLIGENCE_VOCAB_USAGE_MIN_WORDS', 3, 2, 100),
    vocabUsageMinRecognitions: envNumber('INTELLIGENCE_VOCAB_USAGE_MIN_RECOGNITIONS', 2, 1, 20),
    masteryWeakLapses: envNumber('INTELLIGENCE_MASTERY_WEAK_LAPSES', 3, 2, 20),
    masteryWeakItems: envNumber('INTELLIGENCE_MASTERY_WEAK_ITEMS', 2, 1, 100),
    grammarWeakLapses: envNumber('INTELLIGENCE_GRAMMAR_WEAK_LAPSES', 2, 2, 20),
    vocabularyDueMin: envNumber('INTELLIGENCE_VOCABULARY_DUE_MIN', 3, 1, 100),
    /* trends */
    trendMinPeriods: envNumber('INTELLIGENCE_TREND_MIN_PERIODS', 2, 2, 12),
    trendDeltaPp: envNumber('INTELLIGENCE_TREND_DELTA_PP', 15, 5, 50),
    trendTimeDeltaPct: envNumber('INTELLIGENCE_TREND_TIME_DELTA_PCT', 25, 10, 90),
    /* routine and plan */
    inactivityDays: envNumber('INTELLIGENCE_INACTIVITY_DAYS', 4, 2, 60),
    consistencyMinActiveDays: envNumber('INTELLIGENCE_CONSISTENCY_MIN_ACTIVE_DAYS', 3, 1, 7),
    planMinTrackedDays: envNumber('INTELLIGENCE_PLAN_MIN_TRACKED_DAYS', 3, 2, 14),
    planMaxGoalMetDays: envNumber('INTELLIGENCE_PLAN_MAX_GOAL_MET_DAYS', 2, 0, 7),
    /* output */
    maxWeaknesses: envNumber('INTELLIGENCE_MAX_WEAKNESSES', 8, 1, 30),
    maxRecommendations: envNumber('INTELLIGENCE_MAX_RECOMMENDATIONS', 5, 1, 12),
    /* exercise question history */
    exerciseMinAttempts: envNumber('INTELLIGENCE_EXERCISE_MIN_ATTEMPTS', 3, 2, 50),
    exerciseRepeatMistakeMin: envNumber('INTELLIGENCE_EXERCISE_REPEAT_MISTAKE_MIN', 2, 2, 50),
    /* proactive */
    proactiveDefaultMaxPerWeek: envNumber('INTELLIGENCE_PROACTIVE_MAX_PER_WEEK', 2, 0, 10),
    proactiveDefaultCooldownHours: envNumber('INTELLIGENCE_PROACTIVE_COOLDOWN_HOURS', 24, 1, 168),
  };
  const out = Object.assign({}, base);
  for (const [key, value] of Object.entries(overrides || {})) {
    if (value !== undefined && value !== null && Number.isFinite(Number(value))) out[key] = Number(value);
  }
  return out;
}

module.exports = { thresholds, envNumber };
