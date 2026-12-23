'use strict';

/* Live content figures and sample content for the public Next.js website.
   The website and the APK read the same JSON files. Nothing here is copied by
   hand: one request reads the actual catalogs, and the release row comes from
   the same SQLite table the app update check uses. */

const fs = require('fs');
const path = require('path');
const config = require('./config');

const files = new Map();
function read(name) {
  if (files.has(name)) return files.get(name);
  let value = null;
  try {
    value = JSON.parse(fs.readFileSync(path.join(config.ROOT, name), 'utf8'));
  } catch (e) {
    value = null;
  }
  files.set(name, value);
  return value;
}

const count = (value) => (Array.isArray(value) ? value.length : 0);
const objCount = (value) => (value && typeof value === 'object' ? Object.keys(value).length : 0);

let lexiconCache = null;
function lexiconStats() {
  if (lexiconCache) return lexiconCache;
  let shards = 0;
  let words = 0;
  let senses = 0;
  try {
    const index = read('lexicon/_index.json') || {};
    for (const name of index.names || []) {
      let shard;
      try {
        shard = JSON.parse(fs.readFileSync(path.join(config.ROOT, 'lexicon', name + '.json'), 'utf8'));
      } catch (e) {
        continue;
      }
      shards += 1;
      for (const entry of Object.values(shard.w || {})) {
        words += 1;
        senses += count(entry && entry.s);
      }
    }
  } catch (e) {
    /* Keep the website alive even if the dictionary folder is missing. */
  }
  lexiconCache = { shards, words, senses };
  return lexiconCache;
}

let statsCache = null;
function stats() {
  if (statsCache) return statsCache;
  const glossary = read('glossary.json') || {};
  const domains = Object.entries(glossary.domains || {})
    .filter(([id, row]) => id !== '_groups' && row && Array.isArray(row.words));
  const vocabularyWords = domains.reduce((sum, [, row]) => sum + row.words.length, 0);

  const grammar = read('grammar.json') || {};
  const phrases = read('phrases.json') || {};
  const phraseTopics = Object.values(phrases.topics || {});
  const stories = read('stories.json') || {};
  const listening = read('listening.json') || {};
  const listenMap = read('listen_map.json') || {};
  const bbc = read('bbc_6min.json') || {};
  const reading = read('reading.json') || {};
  const books = read('books.json') || {};
  const journeys = read('journeys.json') || {};
  const pathDoc = read('path.json') || {};
  const daily = read('daily.json') || {};
  const lemma = lexiconStats();

  statsCache = {
    dictionary_words: lemma.words,
    dictionary_senses: lemma.senses,
    dictionary_shards: lemma.shards,
    vocabulary_words: vocabularyWords,
    vocabulary_domains: domains.length,
    word_arch_words: objCount((read('word_arch.json') || {}).words),
    grammar_topics: objCount(grammar.topics),
    phrase_topics: phraseTopics.length,
    phrases: phraseTopics.reduce((sum, row) => sum + count(row && row.phrases), 0),
    stories: count(stories.stories),
    story_levels: count(stories.levels),
    story_words: (stories.totals && stories.totals.words) || 0,
    listening_levels: count(listening.levels),
    listening_lines: (listening.levels || []).reduce((sum, row) => sum + count(row && row.sentences), 0),
    listen_topics: count(listenMap.topics),
    listen_conversations: count(listenMap.conversations),
    bbc_episodes: count(bbc.episodes),
    reading_strategies: count(reading.strategies),
    reading_words: (reading.totals && reading.totals.words) || 0,
    books: count(books.books),
    journeys: count(journeys.journeys),
    path_levels: count(pathDoc.levels),
    daily_words: count(daily.words),
    daily_expressions: count(daily.expressions),
    daily_conversations: count(daily.conversations),
  };
  return statsCache;
}

function demo() {
  const daily = read('daily.json') || {};
  const pathDoc = read('path.json') || {};
  const word = (daily.words || [])[0] || null;
  const expression = (daily.expressions || [])[0] || null;
  const conversation = (daily.conversations || [])[0] || null;
  const levels = (pathDoc.levels || []).map((level) => ({
    id: level.id,
    label: level.label,
    name_fa: (level.name && level.name.fa) || '',
    can_fa: (level.can && level.can.fa) || '',
  }));
  return {
    word: word ? {
      en: word.en, fa: word.fa, pos: word.pos || '', ipa: word.ipa || '',
      level: word.level || '', definition_fa: (word.def && word.def.fa) || '',
      example_en: (word.examples && word.examples[0] && word.examples[0].en) || '',
      example_fa: (word.examples && word.examples[0] && word.examples[0].fa) || '',
    } : null,
    expression: expression ? {
      en: expression.en, fa: expression.fa, level: expression.level || '',
      when_fa: (expression.when && expression.when.fa) || '',
    } : null,
    conversation: conversation ? {
      topic_fa: (conversation.topic && conversation.topic.fa) || '',
      topic_en: (conversation.topic && conversation.topic.en) || '',
      level: conversation.level || '',
      setting_fa: (conversation.setting && conversation.setting.fa) || '',
      turns: (conversation.turns || []).slice(0, 3).map((turn) => ({
        who: turn.who || '', en: turn.en || '', fa: turn.fa || '',
      })),
    } : null,
    levels,
  };
}

module.exports = { stats, demo, lexiconStats };
