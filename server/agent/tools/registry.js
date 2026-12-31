'use strict';

/* Centralized Agent tool registry. Every tool declares its schema, access
   class, authorization requirement, and backend handler. The model can only
   request these names; it cannot run SQL, shell code, or arbitrary handlers. */

const data = require('./data');
const navigation = require('./navigation');
const content = require('../../content');
const intelligence = require('./intelligence');

function summarizeGoal(args) {
  return `Change your daily learning goal to ${args.minutes} minutes. / تغییر هدف روزانه به ${args.minutes} دقیقه`;
}

const TOOLS = [
  {
    name: 'get_user_profile',
    description: 'Get the signed-in user\'s own Fluentify profile and learning preferences. Use for questions about my profile, account, or current settings.',
    category: 'profile', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => data.getProfile(ctx.user),
  },
  {
    name: 'get_user_level',
    description: 'Get the signed-in user\'s recorded English CEFR level and assessment information. Use for questions about my level or assessment result.',
    category: 'profile', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => data.getUserLevel(ctx.user),
  },
  {
    name: 'get_learning_progress',
    description: 'Get the signed-in user\'s actual learning progress from synced records: completed lessons and levels, study time, saved review items, and level. Use for questions like how many lessons I completed.',
    category: 'progress', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => data.getLearningProgress(ctx.user),
  },
  {
    name: 'get_today_tasks',
    description: 'Get the activities planned in the signed-in user\'s saved study plan for today, plus today\'s goal and studied minutes. Does not invent tasks that are not stored.',
    category: 'progress', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => data.getTodayTasks(ctx.user),
  },
  {
    name: 'get_weekly_progress',
    description: 'Get the signed-in user\'s tracked weekly study time over the last seven days and total progress. Returns only tracked data.',
    category: 'progress', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => data.getWeeklyProgress(ctx.user),
  },
  {
    name: 'get_study_plan',
    description: 'Get the signed-in user\'s saved study plan, daily goal, and plan status.',
    category: 'study_plan', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => data.getStudyPlan(ctx.user),
  },
  {
    name: 'update_study_goal',
    description: 'Change the signed-in adult user\'s daily learning goal. Allowed values are 5, 10, 15, 30, or 60 minutes. This is a write operation and requires explicit user confirmation before execution.',
    category: 'study_plan', access: 'write', requiresAuth: true, requiresConfirmation: true, audience: ['adult'],
    parameters: {
      type: 'object',
      properties: {
        minutes: { type: 'integer', enum: [5, 10, 15, 30, 60], description: 'New daily goal in minutes.' },
      },
      required: ['minutes'],
      additionalProperties: false,
    },
    summary: summarizeGoal,
    resultAction: (result) => ({ type: 'apply_goal', key: result.key, minutes: result.minutes }),
    handler: (args, ctx) => data.executeUpdateStudyGoal(ctx.user, args),
  },
  {
    name: 'search_learning_content',
    description: 'Search Fluentify educational content (vocabulary, grammar, reading, listening, stories, books, phrases, bbc). Returns metadata and ids; locked items do not expose protected content.',
    category: 'content', access: 'read', requiresAuth: false, audience: ['adult', 'kids'],
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 200, description: 'Topic, word, title, or phrase to search for.' },
        category: { type: 'string', maxLength: 40, description: 'Optional content category: vocabulary, grammar, reading, listening, stories, books, phrases, bbc. Writing, speaking, and exercises are not standalone content libraries.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    handler: (args, ctx) => content.toolSearch(args.query, args.category || 'all', content.toolGate(ctx.user), ctx.user),
  },
  {
    name: 'get_learning_content',
    description: 'Get one Fluentify educational item by category and id returned from search_learning_content. Respects Free and Premium access; locked items return metadata only.',
    category: 'content', access: 'read', requiresAuth: false, audience: ['adult', 'kids'],
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string', minLength: 1, maxLength: 40, description: 'Content category.' },
        id: { type: 'string', minLength: 1, maxLength: 160, description: 'Item id from search_learning_content.' },
      },
      required: ['category', 'id'],
      additionalProperties: false,
    },
    handler: (args, ctx) => content.toolGet(args.category, args.id, content.toolGate(ctx.user), ctx.user),
  },
  {
    name: 'get_available_features',
    description: 'Get the features and content access available to this user, including feature flags, audience mode (Kids or Adults), Premium requirements, and implementation status where recorded.',
    category: 'navigation', access: 'read', requiresAuth: false, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => data.getAvailableFeatures(ctx.user),
  },
  {
    name: 'navigate_to_page',
    description: 'Request that the Fluentify frontend opens an approved application panel. Accepts a panel id or approved section name only, never an external URL. Returns a structured action; navigation is not confirmed until the frontend opens it.',
    category: 'navigation', access: 'read', requiresAuth: false, audience: ['adult', 'kids'],
    parameters: {
      type: 'object',
      properties: {
        destination: { type: 'string', minLength: 1, maxLength: 80, description: 'Approved panel id or section name, for example vpanel, gpanel, rdpanel, lpanel, pathpanel, acpanel, kpanel.' },
      },
      required: ['destination'],
      additionalProperties: false,
    },
    handler: (args, ctx) => navigation.navigateToPage(ctx.user, args),
  },
  {
    name: 'get_subscription_status',
    description: 'Get the signed-in user\'s subscription plan, active status, and access allowances. Never returns payment credentials.',
    category: 'subscription', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => data.getSubscriptionStatus(ctx.user),
  },
  {
    name: 'get_learning_weaknesses',
    description: 'Get the signed-in user\'s evidence-based learning weaknesses with confidence and supporting records. Use for questions about weaknesses, repeated mistakes, or what to improve.',
    category: 'intelligence', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => intelligence.getLearningWeaknesses(args, ctx),
  },
  {
    name: 'get_learning_trends',
    description: 'Get the signed-in user\'s deterministic learning trends (study time, level changes) over recent periods.',
    category: 'intelligence', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 100 } }, required: [], additionalProperties: false },
    handler: (args, ctx) => intelligence.getLearningTrends(args, ctx),
  },
  {
    name: 'get_learning_recommendations',
    description: 'Get personalized, evidence-based learning recommendations for the signed-in user.',
    category: 'intelligence', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: { status: { type: 'string', maxLength: 20 } }, required: [], additionalProperties: false },
    handler: (args, ctx) => intelligence.getLearningRecommendations(args, ctx),
  },
  {
    name: 'get_learner_memory',
    description: 'Get structured learner memory records for the signed-in user. Can filter by category and key. Memory is user-controlled.',
    category: 'intelligence', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: { category: { type: 'string', maxLength: 40 }, key: { type: 'string', maxLength: 120 } }, required: [], additionalProperties: false },
    handler: (args, ctx) => intelligence.getLearnerMemory(args, ctx),
  },
  {
    name: 'update_learner_memory',
    description: 'Store or correct a structured learner memory record for the signed-in user. Requires explicit user confirmation before execution.',
    category: 'intelligence', access: 'write', requiresAuth: true, requiresConfirmation: true, audience: ['adult', 'kids'],
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string', minLength: 1, maxLength: 40 },
        key: { type: 'string', minLength: 1, maxLength: 120 },
        value: { type: 'string', maxLength: 500 },
        source: { type: 'string', maxLength: 40 },
      },
      required: ['category', 'key', 'value'],
      additionalProperties: false,
    },
    summary: (args) => `Save learner memory "${args.category}/${args.key}". / ذخیره حافظه یادگیری`,
    handler: (args, ctx) => intelligence.executeUpdateLearnerMemory(args, ctx),
  },
  {
    name: 'delete_learner_memory',
    description: 'Delete a structured learner memory record for the signed-in user. Requires explicit user confirmation before execution.',
    category: 'intelligence', access: 'write', requiresAuth: true, requiresConfirmation: true, audience: ['adult', 'kids'],
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string', maxLength: 40 },
        key: { type: 'string', maxLength: 120 },
        id: { type: 'string', maxLength: 80 },
      },
      required: [],
      additionalProperties: false,
    },
    summary: (args) => `Delete learner memory ${args.category || ''}/${args.key || args.id || ''}. / حذف حافظه یادگیری`,
    handler: (args, ctx) => intelligence.executeDeleteLearnerMemory(args, ctx),
  },
  {
    name: 'get_study_plan_optimization',
    description: 'Get a proposed study-plan optimization with reasons and changes. Does not apply changes.',
    category: 'intelligence', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => intelligence.getStudyPlanOptimization(args, ctx),
  },
  {
    name: 'apply_study_plan_optimization',
    description: 'Apply a previously proposed study-plan optimization. Requires explicit user confirmation before execution. Preserves history and only applies after confirmation.',
    category: 'intelligence', access: 'write', requiresAuth: true, requiresConfirmation: true, audience: ['adult', 'kids'],
    parameters: {
      type: 'object',
      properties: {
        version_id: { type: 'string', maxLength: 80 },
        plan: { type: 'object' },
      },
      required: [],
      additionalProperties: false,
    },
    summary: () => 'Apply the proposed study plan optimization. / اعمال بهینه‌سازی برنامه مطالعاتی',
    handler: (args, ctx) => intelligence.executeApplyStudyPlanOptimization(args, ctx),
  },
  {
    name: 'get_proactive_suggestions',
    description: 'Get proactive learning suggestions and reminders generated for the signed-in user.',
    category: 'intelligence', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: { status: { type: 'string', maxLength: 20 } }, required: [], additionalProperties: false },
    handler: (args, ctx) => intelligence.getProactiveSuggestions(args, ctx),
  },
  {
    name: 'get_notification_preferences',
    description: 'Get the signed-in user\'s proactive notification preferences.',
    category: 'intelligence', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => intelligence.getNotificationPreferences(args, ctx),
  },
  {
    name: 'update_notification_preferences',
    description: 'Update the signed-in user\'s proactive notification preferences. Requires explicit user confirmation before execution.',
    category: 'intelligence', access: 'write', requiresAuth: true, requiresConfirmation: true, audience: ['adult', 'kids'],
    parameters: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean' },
        quiet_hours_start: { type: 'string', maxLength: 5 },
        quiet_hours_end: { type: 'string', maxLength: 5 },
        max_per_week: { type: 'integer', minimum: 0, maximum: 20 },
        cooldown_hours: { type: 'integer', minimum: 1, maximum: 168 },
      },
      required: [],
      additionalProperties: false,
    },
    summary: () => 'Update proactive notification preferences. / تغییر تنظیمات اعلان‌های هوشمند',
    handler: (args, ctx) => intelligence.executeUpdateNotificationPreferences(args, ctx),
  },
  {
    name: 'run_learning_analysis',
    description: 'Run deterministic learner intelligence analysis now for the signed-in user and refresh weaknesses, trends, and recommendations.',
    category: 'intelligence', access: 'read', requiresAuth: true, audience: ['adult', 'kids'],
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    handler: (args, ctx) => intelligence.runLearningAnalysis(args, ctx),
  },
];

const BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

function getTool(name) {
  return BY_NAME.get(String(name || '')) || null;
}

function toolDefinitions() {
  return TOOLS.map((tool) => ({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  }));
}

function validateValue(schema, value, field) {
  if (!schema || typeof schema !== 'object') return null;
  const type = schema.type;
  if (type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return `${field} must be an object.`;
    const props = schema.properties || {};
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const key of required) {
      if (!Object.prototype.hasOwnProperty.call(value, key) || value[key] === undefined) return `${field}.${key} is required.`;
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.prototype.hasOwnProperty.call(props, key)) return `${field}.${key} is not an allowed parameter.`;
      }
    }
    for (const [key, propSchema] of Object.entries(props)) {
      if (!Object.prototype.hasOwnProperty.call(value, key) || value[key] === undefined) continue;
      const err = validateValue(propSchema, value[key], field + '.' + key);
      if (err) return err;
    }
    return null;
  }
  if (type === 'string') {
    if (typeof value !== 'string') return `${field} must be a string.`;
    if (Number.isFinite(schema.minLength) && value.length < schema.minLength) return `${field} is too short.`;
    if (Number.isFinite(schema.maxLength) && value.length > schema.maxLength) return `${field} is too long.`;
  } else if (type === 'integer') {
    if (typeof value !== 'number' || !Number.isInteger(value)) return `${field} must be an integer.`;
    if (Number.isFinite(schema.minimum) && value < schema.minimum) return `${field} is too small.`;
    if (Number.isFinite(schema.maximum) && value > schema.maximum) return `${field} is too large.`;
  } else if (type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return `${field} must be a number.`;
  } else if (type === 'boolean') {
    if (typeof value !== 'boolean') return `${field} must be a boolean.`;
  } else if (type === 'array') {
    if (!Array.isArray(value)) return `${field} must be an array.`;
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return `${field} must be one of: ${schema.enum.join(', ')}.`;
  return null;
}

function validateArgs(tool, args) {
  const value = args == null ? {} : args;
  if (typeof value !== 'object' || Array.isArray(value)) return { ok: false, error: 'Tool arguments must be a JSON object.' };
  const err = validateValue(tool.parameters, value, 'arguments');
  return err ? { ok: false, error: err } : { ok: true, args: value };
}

module.exports = { TOOLS, getTool, toolDefinitions, validateArgs, validateValue };
