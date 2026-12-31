'use strict';

/* Backend functions behind the Agent data tools. Every query is scoped by the
   authenticated user's id supplied by the caller; tool arguments never carry a
   user id. Synced app records are read as data, never executed. */

const { db } = require('../../db');
const auth = require('../../auth');
const chatQuota = require('../../chat-quota');
const lessons = require('../../lessons');

const GOAL_KEY = 'fluentify.home.goal.v1';
const GOAL_OPTIONS = [5, 10, 15, 30, 60];
const GOAL_DEFAULT = 10;

function toolErr(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function safeJson(text, fallback) {
  if (text == null || text === '') return fallback;
  try { return JSON.parse(text); } catch (e) { return fallback; }
}

function decodeSyncRow(row) {
  if (!row) return null;
  let value = safeJson(row.data, null);
  if (value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, 'value')) {
    value = value.value;
  }
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch (e) { /* keep raw string */ }
  }
  return {
    collection: row.collection,
    key: row.record_id,
    value,
    revision: row.revision,
    updated_at: row.updated_at,
  };
}

function syncMap(userId) {
  const rows = db.prepare(`SELECT collection, record_id, data, revision, updated_at
    FROM sync_records WHERE user_id = ? AND deleted = 0
    ORDER BY updated_at ASC, revision ASC`).all(String(userId || ''));
  const map = new Map();
  for (const row of rows) {
    const decoded = decodeSyncRow(row);
    if (decoded) map.set(decoded.key, decoded);
  }
  return map;
}

function findSync(map, key) {
  return map.get(key) || null;
}

function getGoalInfo(userId, mapArg) {
  const map = mapArg || syncMap(userId);
  const rec = findSync(map, GOAL_KEY);
  const raw = rec && rec.value;
  let minutes = raw && typeof raw === 'object' ? Number(raw.minutes) : NaN;
  if (!Number.isInteger(minutes) || !GOAL_OPTIONS.includes(minutes)) {
    return { minutes: GOAL_DEFAULT, source: 'default', updated_at: null, stored: false };
  }
  return { minutes, source: 'synced_settings', updated_at: rec.updated_at || null, stored: true };
}

function latestSitting(userId) {
  return db.prepare(`SELECT id, user_id, result_at, overall, status, result_json,
      evaluation_json, study_plan_json, completed_at, updated_at
    FROM assessment_sittings
    WHERE user_id = ? AND status = 'done' AND (? <> '' OR result_json <> '{}')
    ORDER BY COALESCE(completed_at, result_at, updated_at) DESC LIMIT 1`).get(String(userId || ''), '') || null;
}

function getLevelInfo(userId, mapArg) {
  const map = mapArg || syncMap(userId);
  const sitting = latestSitting(userId);
  if (sitting) {
    const result = safeJson(sitting.result_json, {}) || {};
    const level = String(sitting.overall || result.overall || result.level || '').trim();
    if (level) {
      return {
        recorded: true, level, source: 'assessment_sitting',
        assessed_at: sitting.result_at || sitting.completed_at || sitting.updated_at || null,
        assessment_id: sitting.id,
        skills: result.skills && typeof result.skills === 'object' ? result.skills : null,
      };
    }
  }
  const rec = findSync(map, 'fluentify.level.v2.result');
  const value = rec && rec.value;
  if (value && typeof value === 'object') {
    const level = String(value.overall || value.level || '').trim();
    if (level) {
      return {
        recorded: true, level, source: 'synced_result',
        assessed_at: value.at || value.date || rec.updated_at || null,
        skills: value.skills && typeof value.skills === 'object' ? value.skills : null,
      };
    }
  }
  return { recorded: false, level: null, source: null, assessed_at: null, skills: null };
}

function getTimeInfo(map) {
  const rec = findSync(map, 'fluentify.time.v1');
  const value = rec && rec.value && typeof rec.value === 'object' ? rec.value : {};
  const days = value.days && typeof value.days === 'object' ? value.days : {};
  const today = chatQuota.dayKey();
  const week = [];
  for (let i = 6; i >= 0; i -= 1) {
    const key = chatQuota.dayKey(new Date(Date.now() - i * 86400000));
    const seconds = Math.max(0, Math.round(Number(days[key]) || 0));
    week.push({ date: key, seconds, minutes: Math.round(seconds / 60) });
  }
  const entries = Object.entries(days).map(([date, seconds]) => [date, Math.max(0, Math.round(Number(seconds) || 0))]);
  const activeDays = entries.filter(([, seconds]) => seconds >= 60).length;
  const totalSeconds = Math.max(0, Math.round(Number(value.total) || entries.reduce((n, [, s]) => n + s, 0)));
  const weeklySeconds = week.reduce((n, d) => n + d.seconds, 0);
  return {
    source: rec ? 'synced_time_record' : 'none',
    total_seconds: totalSeconds,
    total_minutes: Math.round(totalSeconds / 60),
    today_date: today,
    today_seconds: Math.max(0, Math.round(Number(days[today]) || 0)),
    weekly_seconds: weeklySeconds,
    weekly_minutes: Math.round(weeklySeconds / 60),
    last_7_days: week,
    tracked_days: entries.length,
    active_days: activeDays,
    updated_at: rec ? rec.updated_at : null,
  };
}

function getPathInfo(map) {
  const rec = findSync(map, 'fluentify.path.v1');
  const value = rec && rec.value && typeof rec.value === 'object' ? rec.value : null;
  if (!value) return { available: false };
  const levels = value.levels && typeof value.levels === 'object' ? value.levels : {};
  const byLevel = [];
  let completedLessons = 0;
  let passedLevels = 0;
  for (const [id, recLevel] of Object.entries(levels)) {
    if (!recLevel || typeof recLevel !== 'object') continue;
    const lessonMap = recLevel.lessons && typeof recLevel.lessons === 'object' ? recLevel.lessons : {};
    const lessonIds = Object.keys(lessonMap);
    const done = lessonIds.filter((key) => lessonMap[key] && (lessonMap[key].done === true || lessonMap[key].completed === true));
    completedLessons += done.length;
    const passed = recLevel.passed === true || recLevel.done === true;
    if (passed) passedLevels += 1;
    if (lessonIds.length || passed || recLevel.started) {
      byLevel.push({ level: id, lessons_started: lessonIds.length, lessons_completed: done.length, passed });
    }
  }
  return {
    available: true,
    completed_lessons: completedLessons,
    completed_levels: passedLevels,
    levels: byLevel,
    updated_at: rec.updated_at || null,
  };
}

function getReviewInfo(map) {
  let saved = 0;
  for (const [key, rec] of map.entries()) {
    if (!key.startsWith('fluentify.review')) continue;
    const value = rec.value;
    if (Array.isArray(value)) saved += value.length;
    else if (value && typeof value === 'object') {
      if (Array.isArray(value.items)) saved += value.items.length;
      else if (Array.isArray(value.words)) saved += value.words.length;
      else saved += Object.keys(value).length;
    }
  }
  return { saved_items: saved };
}

function compactPlan(rawPlan, source) {
  if (!rawPlan || typeof rawPlan !== 'object') return null;
  const sections = Array.isArray(rawPlan.sections)
    ? rawPlan.sections.slice(0, 12).map((s) => (s && typeof s === 'object'
      ? { id: String(s.id || ''), title: String(s.title || s.name || s.id || '') }
      : { id: String(s || ''), title: String(s || '') }))
    : [];
  const steps = Array.isArray(rawPlan.steps) ? rawPlan.steps.slice(0, 10).map((s) => String(s).slice(0, 240)) : [];
  const focus = Array.isArray(rawPlan.focus) ? rawPlan.focus.slice(0, 10).map((s) => String(s).slice(0, 200)) : [];
  return {
    source,
    title: String(rawPlan.title || 'Study plan').slice(0, 160),
    level: String(rawPlan.level || '').slice(0, 20),
    created_at: rawPlan.created || rawPlan.created_at || rawPlan.at || null,
    daily_minutes: Number.isFinite(Number(rawPlan.daily_minutes)) ? Number(rawPlan.daily_minutes) : null,
    focus,
    steps,
    sections,
    status: rawPlan.status || 'saved',
  };
}

function getPlanInfo(userId, mapArg) {
  const map = mapArg || syncMap(userId);
  const sitting = latestSitting(userId);
  if (sitting && sitting.study_plan_json) {
    const plan = compactPlan(safeJson(sitting.study_plan_json, null), 'assessment_sitting');
    if (plan) return plan;
  }
  const rec = findSync(map, 'fluentify.studyplan.v1');
  if (rec && rec.value) {
    const plan = compactPlan(rec.value, 'synced_study_plan');
    if (plan) return plan;
  }
  return null;
}

function getProfile(user) {
  const row = db.prepare(`SELECT id, username, name, age, audience, status, created_at
    FROM users WHERE id = ?`).get(String(user.id));
  if (!row) throw toolErr('not_found', 'The account could not be found.');
  const map = syncMap(user.id);
  const goal = getGoalInfo(user.id, map);
  const level = getLevelInfo(user.id, map);
  const sub = db.prepare('SELECT plan, status FROM subscriptions WHERE user_id = ?').get(user.id) || null;
  return {
    user_id: row.id,
    username: row.username || '',
    display_name: row.name || row.username || '',
    age_group: row.age != null ? (Number(row.age) < 13 ? 'kids' : 'adult') : null,
    audience: row.audience || 'adult',
    status: row.status || 'active',
    account_created_at: row.created_at || null,
    subscription: { plan: sub ? sub.plan : 'free', status: sub ? sub.status : 'none' },
    preferences: {
      daily_goal_minutes: goal.minutes,
      daily_goal_source: goal.source,
      languages: ['English', 'Persian'],
    },
    current_level: level.recorded ? level.level : null,
  };
}

function getUserLevel(user) {
  const info = getLevelInfo(user.id);
  if (!info.recorded) {
    return { recorded: false, level: null, message: 'No completed level assessment or saved level result was found for this account.' };
  }
  return {
    recorded: true,
    level: info.level,
    source: info.source,
    assessed_at: info.assessed_at,
    assessment_id: info.assessment_id || undefined,
    skills: info.skills || undefined,
  };
}

function getLearningProgress(user) {
  const map = syncMap(user.id);
  const time = getTimeInfo(map);
  const path = getPathInfo(map);
  const review = getReviewInfo(map);
  const level = getLevelInfo(user.id, map);
  const plan = getPlanInfo(user.id, map);
  const hasAny = map.size > 0 || level.recorded || !!plan;
  if (!hasAny) {
    return {
      available: false,
      reason: 'No synced learning records or level assessment were found for this account yet. Progress is mainly stored on the device and appears here after the app syncs.',
    };
  }
  return {
    available: true,
    source: 'synced_app_records',
    completed_lessons: path.available ? path.completed_lessons : null,
    completed_levels: path.available ? path.completed_levels : null,
    path: path.available ? path : null,
    study_time: {
      total_minutes: time.total_minutes,
      today_minutes: Math.round(time.today_seconds / 60),
      weekly_minutes: time.weekly_minutes,
      active_days: time.active_days,
      tracked_days: time.tracked_days,
    },
    review: review,
    level: level.recorded ? { level: level.level, assessed_at: level.assessed_at, source: level.source } : null,
    study_plan_available: !!plan,
    synced_records: map.size,
    last_synced_at: Array.from(map.values()).reduce((latest, r) => (r.updated_at && r.updated_at > latest ? r.updated_at : latest), '') || null,
  };
}

const PANEL_CATEGORIES = {
  vpanel: 'vocabulary', gpanel: 'grammar', rdpanel: 'reading', lpanel: 'listening',
  dpanel: 'daily', stpanel: 'stories', fpanel: 'sentences', bpanel: 'books',
  pathpanel: 'learning_path', rpanel: 'review', wqpanel: 'weekly_quiz', prpanel: 'practice',
};

function getTodayTasks(user) {
  const map = syncMap(user.id);
  const goal = getGoalInfo(user.id, map);
  const plan = getPlanInfo(user.id, map);
  const time = getTimeInfo(map);
  if (!plan) {
    return {
      available: false,
      daily_goal_minutes: goal.minutes,
      goal_source: goal.source,
      today_study_minutes: Math.round(time.today_seconds / 60),
      reason: 'No saved study plan was found for this account. The app builds its on-device daily view from the local plan; no tasks are invented here.',
    };
  }
  const tasks = (plan.sections || []).map((s) => ({
    activity_name: s.title || s.id,
    panel: s.id,
    category: PANEL_CATEGORIES[s.id] || 'learning',
    planned_duration_minutes: null,
    completion_status: 'not_tracked_per_task',
    destination: s.id ? { panel: s.id } : null,
  }));
  return {
    available: tasks.length > 0,
    date: time.today_date,
    daily_goal_minutes: goal.minutes,
    goal_source: goal.source,
    today_study_minutes: Math.round(time.today_seconds / 60),
    tasks,
    note: 'Task order comes from the saved study plan. Per-task durations and completion are not stored by the app; today\'s studied minutes come from the synced time record.',
  };
}

function getWeeklyProgress(user) {
  const map = syncMap(user.id);
  const time = getTimeInfo(map);
  const path = getPathInfo(map);
  const hasTime = time.tracked_days > 0 || time.total_seconds > 0;
  if (!hasTime && !path.available) {
    return { available: false, reason: 'No synced study-time or learning-path records were found for this account.' };
  }
  return {
    available: true,
    source: 'synced_app_records',
    week_ending: time.today_date,
    weekly_minutes: time.weekly_minutes,
    weekly_seconds: time.weekly_seconds,
    active_days_this_week: time.last_7_days.filter((d) => d.seconds >= 60).length,
    last_7_days: time.last_7_days,
    total_minutes_all_time: time.total_minutes,
    completed_lessons: path.available ? path.completed_lessons : null,
    completed_levels: path.available ? path.completed_levels : null,
    note: 'Only days recorded in the synced study-time record are counted.',
  };
}

function getStudyPlan(user) {
  const map = syncMap(user.id);
  const plan = getPlanInfo(user.id, map);
  const goal = getGoalInfo(user.id, map);
  const time = getTimeInfo(map);
  if (!plan) {
    return {
      available: false,
      daily_goal_minutes: goal.minutes,
      daily_goal_source: goal.source,
      message: 'No saved study plan was found for this account yet. A plan is created after the level assessment.',
    };
  }
  return {
    available: true,
    plan,
    daily_goal_minutes: goal.minutes,
    daily_goal_source: goal.source,
    today_study_minutes: Math.round(time.today_seconds / 60),
  };
}

function executeUpdateStudyGoal(user, args) {
  const minutes = args && args.minutes;
  if (!Number.isInteger(minutes) || !GOAL_OPTIONS.includes(minutes)) {
    throw toolErr('invalid_arguments', 'Daily goal must be one of: 5, 10, 15, 30, 60 minutes.');
  }
  if (user.audience === 'kids') {
    throw toolErr('unsupported_for_audience', 'Daily minute goals are an adult learning setting; the Kids experience uses its own activities.');
  }
  const existingUser = db.prepare('SELECT id FROM users WHERE id = ?').get(user.id);
  if (!existingUser) throw toolErr('not_found', 'The account could not be found.');
  const now = auth.iso();
  const value = JSON.stringify({ minutes });
  const data = JSON.stringify({ value });
  const tx = db.transaction(() => {
    const previous = db.prepare(`SELECT data, revision FROM sync_records
      WHERE user_id = ? AND collection = 'settings' AND record_id = ?`).get(user.id, GOAL_KEY);
    const rev = previous ? Number(previous.revision || 0) + 1 : 1;
    db.prepare(`INSERT INTO sync_records
      (user_id, collection, record_id, data, client_updated_at, updated_at, revision, deleted)
      VALUES (?, 'settings', ?, ?, ?, ?, ?, 0)
      ON CONFLICT(user_id, collection, record_id) DO UPDATE SET
        data = excluded.data, client_updated_at = excluded.client_updated_at,
        updated_at = excluded.updated_at, revision = excluded.revision, deleted = 0`)
      .run(user.id, GOAL_KEY, data, now, now, rev);
    const saved = db.prepare(`SELECT data, revision, updated_at FROM sync_records
      WHERE user_id = ? AND collection = 'settings' AND record_id = ? AND deleted = 0`).get(user.id, GOAL_KEY);
    const decoded = decodeSyncRow(saved && Object.assign({ collection: 'settings', record_id: GOAL_KEY }, saved));
    const savedMinutes = decoded && decoded.value && Number(decoded.value.minutes);
    if (!saved || savedMinutes !== minutes) throw toolErr('write_verification_failed', 'The goal could not be verified after saving.');
    const previousDecoded = previous ? decodeSyncRow(Object.assign({ collection: 'settings', record_id: GOAL_KEY }, previous)) : null;
    const prevMinutes = previousDecoded && previousDecoded.value && Number(previousDecoded.value.minutes);
    return {
      updated: true,
      verified: true,
      minutes,
      previous_minutes: Number.isInteger(prevMinutes) && prevMinutes > 0 ? prevMinutes : null,
      key: GOAL_KEY,
      collection: 'settings',
      revision: saved.revision,
      updated_at: saved.updated_at,
      persistence: 'server sync_records; frontend apply_goal action updates the local device key',
    };
  });
  return tx();
}

function getSubscriptionStatus(user) {
  const row = db.prepare(`SELECT plan, status, current_period_end, updated_at
    FROM subscriptions WHERE user_id = ?`).get(user.id) || null;
  const plan = row ? row.plan : 'free';
  const status = row ? row.status : 'none';
  const active = !!row && plan !== 'free' && (status === 'active' || status === 'trialing');
  const accessPolicy = lessons.lessonAccess();
  return {
    plan,
    status,
    active,
    premium: active,
    entitled: active,
    current_period_end: row && row.current_period_end ? row.current_period_end : null,
    updated_at: row ? row.updated_at : null,
    daily_chat_allowance: chatQuota.allowanceFor(user),
    access_policy: {
      mode: accessPolicy.mode || (active ? 'premium' : 'limited'),
      premium_required_for_all_content: accessPolicy.mode === 'limited' && !active,
    },
    billing_details_stored: false,
  };
}

const FEATURE_STATUS = {
  chatbot: { feature_id: 'ai-assistant', status: 'IMPLEMENTED' },
  vocabulary: { feature_id: 'vocabulary', status: 'IMPLEMENTED' },
  grammar: { feature_id: 'grammar', status: 'IMPLEMENTED' },
  reading: { feature_id: 'reading', status: 'IMPLEMENTED' },
  listening: { feature_id: 'listening', status: 'IMPLEMENTED' },
  assessments: { feature_id: 'level-assessment', status: 'IMPLEMENTED' },
  kids_games: { feature_id: 'kids-games', status: 'IMPLEMENTED' },
  sync: { feature_id: 'progress-tracking', status: 'IMPLEMENTED' },
  subscriptions: { feature_id: 'subscriptions', status: 'PARTIALLY_IMPLEMENTED' },
};

function getAvailableFeatures(user) {
  const audience = user && user.audience === 'kids' ? 'kids' : 'adult';
  const premium = user ? chatQuota.isPremium(user) : false;
  let flags = [];
  try {
    flags = db.prepare(`SELECT key, description, enabled, platforms, audiences, subscription_required
      FROM feature_flags ORDER BY key`).all();
  } catch (e) { flags = []; }
  const features = [];
  for (const f of flags) {
    let platforms = [], audiences = [];
    try { platforms = JSON.parse(f.platforms || '[]'); } catch (e) { platforms = []; }
    try { audiences = JSON.parse(f.audiences || '[]'); } catch (e) { audiences = []; }
    const audienceSupported = !Array.isArray(audiences) || !audiences.length || audiences.includes(audience);
    const platformSupported = !Array.isArray(platforms) || !platforms.length || platforms.includes('web');
    const enabled = !!f.enabled && audienceSupported && platformSupported;
    const requiresPremium = !!f.subscription_required;
    const status = FEATURE_STATUS[f.key] || null;
    features.push({
      key: f.key,
      description: f.description || '',
      available: enabled && (!requiresPremium || premium),
      enabled,
      available_for_audience: audienceSupported,
      subscription_required: requiresPremium,
      implementation_status: status ? status.status : null,
      feature_id: status ? status.feature_id : null,
    });
  }
  const access = lessons.lessonAccess();
  return {
    authenticated: !!user,
    audience,
    premium,
    features,
    content_access: {
      policy_mode: access.mode || (premium ? 'premium' : 'limited'),
      note: 'Free accounts can open the limited sample content; Premium accounts can open all content. Feature flags are applied on top of this policy.',
    },
    agent_capabilities: {
      read_user_data: !!user,
      update_daily_goal_with_confirmation: !!user && audience !== 'kids',
      navigation_actions: true,
      content_search: true,
    },
  };
}

module.exports = {
  GOAL_KEY, GOAL_OPTIONS, GOAL_DEFAULT,
  syncMap, findSync, decodeSyncRow, safeJson,
  getGoalInfo, getLevelInfo, getPlanInfo, getTimeInfo, getPathInfo,
  getProfile, getUserLevel, getLearningProgress, getTodayTasks, getWeeklyProgress,
  getStudyPlan, executeUpdateStudyGoal, getSubscriptionStatus, getAvailableFeatures,
  getReviewInfo,
};
