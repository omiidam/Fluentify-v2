import fs from 'node:fs';
import path from 'node:path';
import {
  cleanSiteSummary,
  type DemoConversation,
  type DemoExpression,
  type DemoWord,
  type PathLevel,
  type ReleaseInfo,
  type SiteStats,
  type SiteSummary,
} from './site';

function rootDir() {
  const fromEnv = process.env.FLUENTIFY_ROOT;
  if (fromEnv) return fromEnv;
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'release.json'))) return cwd;
  return path.resolve(cwd, '..');
}

function readJson<T>(root: string, name: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')) as T;
  } catch {
    return fallback;
  }
}

const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);
const objCount = (value: unknown) =>
  value && typeof value === 'object' ? Object.keys(value as Record<string, unknown>).length : 0;

type AnyDoc = Record<string, any>;

function computeStats(root: string): SiteStats {
  const glossary = readJson<AnyDoc>(root, 'glossary.json', {});
  const domains = Object.entries(glossary.domains || {}).filter(
    ([id, row]: [string, any]) => id !== '_groups' && row && Array.isArray(row.words),
  );
  const vocabularyWords = domains.reduce(
    (sum, [, row]: [string, any]) => sum + row.words.length,
    0,
  );
  const grammar = readJson<AnyDoc>(root, 'grammar.json', {});
  const phrases = readJson<AnyDoc>(root, 'phrases.json', {});
  const phraseTopics = Object.values(phrases.topics || {}) as AnyDoc[];
  const stories = readJson<AnyDoc>(root, 'stories.json', {});
  const listening = readJson<AnyDoc>(root, 'listening.json', {});
  const listenMap = readJson<AnyDoc>(root, 'listen_map.json', {});
  const bbc = readJson<AnyDoc>(root, 'bbc_6min.json', {});
  const reading = readJson<AnyDoc>(root, 'reading.json', {});
  const books = readJson<AnyDoc>(root, 'books.json', {});
  const journeys = readJson<AnyDoc>(root, 'journeys.json', {});
  const pathDoc = readJson<AnyDoc>(root, 'path.json', {});
  const daily = readJson<AnyDoc>(root, 'daily.json', {});
  const wordArch = readJson<AnyDoc>(root, 'word_arch.json', {});

  let dictionaryWords = 0;
  let dictionarySenses = 0;
  let dictionaryShards = 0;
  const index = readJson<{ names?: string[] }>(root, 'lexicon/_index.json', {});
  for (const name of index.names || []) {
    try {
      const shard = JSON.parse(
        fs.readFileSync(path.join(root, 'lexicon', `${name}.json`), 'utf8'),
      ) as AnyDoc;
      dictionaryShards += 1;
      for (const entry of Object.values(shard.w || {}) as AnyDoc[]) {
        dictionaryWords += 1;
        dictionarySenses += count(entry?.s);
      }
    } catch {
      /* A missing shard must not stop the static site build. */
    }
  }

  return {
    dictionary_words: dictionaryWords,
    dictionary_senses: dictionarySenses,
    dictionary_shards: dictionaryShards,
    vocabulary_words: vocabularyWords,
    vocabulary_domains: domains.length,
    word_arch_words: objCount(wordArch.words),
    grammar_topics: objCount(grammar.topics),
    phrase_topics: phraseTopics.length,
    phrases: phraseTopics.reduce((sum, row) => sum + count(row?.phrases), 0),
    stories: count(stories.stories),
    story_levels: count(stories.levels),
    story_words: Number(stories.totals?.words) || 0,
    listening_levels: count(listening.levels),
    listening_lines: ((listening.levels || []) as AnyDoc[]).reduce(
      (sum, row) => sum + count(row?.sentences),
      0,
    ),
    listen_topics: count(listenMap.topics),
    listen_conversations: count(listenMap.conversations),
    bbc_episodes: count(bbc.episodes),
    reading_strategies: count(reading.strategies),
    reading_words: Number(reading.totals?.words) || 0,
    books: count(books.books),
    journeys: count(journeys.journeys),
    path_levels: count(pathDoc.levels),
    daily_words: count(daily.words),
    daily_expressions: count(daily.expressions),
    daily_conversations: count(daily.conversations),
  };
}

function computeDemo(root: string) {
  const daily = readJson<AnyDoc>(root, 'daily.json', {});
  const pathDoc = readJson<AnyDoc>(root, 'path.json', {});
  const rawWord = (daily.words || [])[0] as AnyDoc | undefined;
  const rawExpression = (daily.expressions || [])[0] as AnyDoc | undefined;
  const rawConversation = (daily.conversations || [])[0] as AnyDoc | undefined;

  const word: DemoWord | null = rawWord
    ? {
        en: rawWord.en,
        fa: rawWord.fa,
        pos: rawWord.pos || '',
        ipa: rawWord.ipa || '',
        level: rawWord.level || '',
        definition_fa: rawWord.def?.fa || '',
        example_en: rawWord.examples?.[0]?.en || '',
        example_fa: rawWord.examples?.[0]?.fa || '',
      }
    : null;
  const expression: DemoExpression | null = rawExpression
    ? {
        en: rawExpression.en,
        fa: rawExpression.fa,
        level: rawExpression.level || '',
        when_fa: rawExpression.when?.fa || '',
      }
    : null;
  const conversation: DemoConversation | null = rawConversation
    ? {
        topic_fa: rawConversation.topic?.fa || '',
        topic_en: rawConversation.topic?.en || '',
        level: rawConversation.level || '',
        setting_fa: rawConversation.setting?.fa || '',
        turns: ((rawConversation.turns || []) as AnyDoc[]).slice(0, 3).map((turn) => ({
          who: turn.who || '',
          en: turn.en || '',
          fa: turn.fa || '',
        })),
      }
    : null;
  const levels: PathLevel[] = ((pathDoc.levels || []) as AnyDoc[]).map((level) => ({
    id: String(level.id || ''),
    label: String(level.label || level.id || ''),
    name_fa: level.name?.fa || '',
    can_fa: level.can?.fa || '',
  }));
  return { word, expression, conversation, levels };
}

export function getSiteSnapshot(): SiteSummary {
  const root = rootDir();
  const meta = readJson<AnyDoc>(root, 'release.json', {});
  const release: ReleaseInfo | null = meta.version_name
    ? {
        id: `rel_${meta.platform || 'android'}_${Number(meta.version_code) || 0}`,
        platform: meta.platform || 'android',
        channel: meta.channel || 'stable',
        version_name: String(meta.version_name),
        version_code: Number(meta.version_code) || 0,
        minimum_version: String(meta.minimum_version || '1.0.0'),
        update_policy: meta.update_policy || 'optional',
        notes_en: String(meta.notes_en || ''),
        notes_fa: String(meta.notes_fa || ''),
        download_url: String(meta.download_url || ''),
        file_size: Number(meta.file_size) || null,
        sha256: meta.sha256 ? String(meta.sha256) : null,
        released_at: null,
        created_at: null,
      }
    : null;

  return cleanSiteSummary({
    schema_version: 1,
    config_version: 0,
    content_version: 0,
    maintenance: { enabled: false },
    announcements: [],
    features: {},
    release,
    releases: release ? [release] : [],
    stats: computeStats(root),
    demo: computeDemo(root),
  });
}
