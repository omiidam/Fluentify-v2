'use strict';

/* Lesson access policy, shared by the admin API, entitlement responses and the
   content routes. A section is one of:
     open    - every lesson is free
     limited - the section's free set is open:
                 Vocabulary: the first N domains in the whole catalog
                 Grammar: the first N lessons of each level
                 Listening: the Travel topic only
                 BBC: the first N episodes
                 Reading: the first strategy only (one strategy)
                 Books: the first lesson of each book (one lesson per book)
     premium - every lesson is locked for free accounts
   Premium accounts always get everything. */

const { setting, setSetting } = require('./db');

const SECTIONS = ['vocabulary', 'grammar', 'listening', 'bbc', 'reading', 'books'];
const LABELS = {
  vocabulary: 'Vocabulary',
  grammar: 'Grammar lessons',
  listening: 'Listening conversations',
  bbc: 'BBC Learning English',
  reading: 'Reading strategies',
  books: 'Books library',
};
const MODES = ['open', 'limited', 'premium'];
const DEFAULTS = {
  vocabulary: 'limited',
  grammar: 'limited',
  listening: 'limited',
  bbc: 'premium',
  reading: 'limited',
  books: 'limited',
};
const READING_FREE_STRATEGIES = 1;
const BOOKS_FREE_LESSONS = 1;

function lessonAccess() {
  let saved = {};
  try {
    const raw = setting('lesson_access', '');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed;
    }
  } catch (e) {
    saved = {};
  }
  const out = {};
  for (const key of SECTIONS) {
    out[key] = MODES.includes(saved[key]) ? saved[key] : DEFAULTS[key];
  }
  return out;
}

function freeOpenPerGroup() {
  const n = Math.round(Number(setting('free_open_per_group', 2)));
  if (!Number.isFinite(n)) return 2;
  return Math.max(0, Math.min(50, n));
}

/* Reading and Books have their own free allowance: one reading strategy,
   and the first lesson of each book. The shared N controls vocabulary,
   grammar and BBC. */
function freeForSection(section, free) {
  if (section === 'reading') return READING_FREE_STRATEGIES;
  if (section === 'books') return BOOKS_FREE_LESSONS;
  return free;
}

function saveLessonAccess(sections, n) {
  const current = lessonAccess();
  const next = { ...current };
  for (const key of SECTIONS) {
    if (sections && sections[key] !== undefined) {
      if (!MODES.includes(sections[key])) {
        const err = new Error(`Invalid access mode for ${key}.`);
        err.code = 'invalid_lesson_access';
        throw err;
      }
      next[key] = sections[key];
    }
  }
  let count = freeOpenPerGroup();
  if (n !== undefined) {
    count = Math.round(Number(n));
    if (!Number.isFinite(count) || count < 0 || count > 50) {
      const err = new Error('Free lessons per group must be between 0 and 50.');
      err.code = 'invalid_lesson_count';
      throw err;
    }
  }
  setSetting('lesson_access', JSON.stringify(next));
  setSetting('free_open_per_group', String(count));
  return { sections: next, free_open_per_group: count };
}

module.exports = {
  SECTIONS, LABELS, MODES, DEFAULTS, READING_FREE_STRATEGIES, BOOKS_FREE_LESSONS,
  lessonAccess, freeOpenPerGroup, freeForSection, saveLessonAccess,
};
