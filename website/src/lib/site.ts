export type Announcement = {
  id: string;
  message_en: string;
  message_fa: string;
  severity: 'info' | 'notice' | 'warning' | 'maintenance' | 'update' | string;
  audience?: string;
  link?: string | null;
};

export type ReleaseInfo = {
  id?: string;
  platform?: string;
  channel?: string;
  version_name: string;
  version_code?: number;
  minimum_version?: string;
  update_policy?: string;
  notes_en?: string;
  notes_fa?: string;
  download_url?: string;
  file_size?: number | null;
  sha256?: string | null;
  released_at?: string | null;
  created_at?: string | null;
};

export type MaintenanceInfo = {
  enabled?: boolean;
  message_en?: string;
  message_fa?: string;
  starts_at?: string | null;
  ends_at?: string | null;
  platforms?: string[];
};

export type SiteStats = {
  dictionary_words: number;
  dictionary_senses: number;
  dictionary_shards: number;
  vocabulary_words: number;
  vocabulary_domains: number;
  word_arch_words: number;
  grammar_topics: number;
  phrase_topics: number;
  phrases: number;
  stories: number;
  story_levels: number;
  story_words: number;
  listening_levels: number;
  listening_lines: number;
  listen_topics: number;
  listen_conversations: number;
  bbc_episodes: number;
  reading_strategies: number;
  reading_words: number;
  books: number;
  journeys: number;
  path_levels: number;
  daily_words: number;
  daily_expressions: number;
  daily_conversations: number;
};

export type DemoWord = {
  en: string;
  fa: string;
  pos?: string;
  ipa?: string;
  level?: string;
  definition_fa?: string;
  example_en?: string;
  example_fa?: string;
};

export type DemoExpression = {
  en: string;
  fa: string;
  level?: string;
  when_fa?: string;
};

export type DemoConversation = {
  topic_fa?: string;
  topic_en?: string;
  level?: string;
  setting_fa?: string;
  turns?: { who: string; en: string; fa: string }[];
};

export type PathLevel = {
  id: string;
  label: string;
  name_fa: string;
  can_fa: string;
};

export type SiteDemo = {
  word?: DemoWord | null;
  expression?: DemoExpression | null;
  conversation?: DemoConversation | null;
  levels?: PathLevel[];
};

export type SiteSummary = {
  schema_version?: number;
  server_time?: string;
  config_version?: number;
  content_version?: number;
  maintenance?: MaintenanceInfo;
  application?: Record<string, unknown>;
  announcements?: Announcement[];
  features?: Record<string, boolean>;
  release?: ReleaseInfo | null;
  releases?: ReleaseInfo[];
  stats: SiteStats;
  demo: SiteDemo;
};

export async function fetchSiteSummary(signal?: AbortSignal): Promise<SiteSummary | null> {
  try {
    const res = await fetch('/api/v1/site', {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) return null;
    const payload = await res.json();
    if (!payload || !payload.ok || !payload.data) return null;
    return payload.data as SiteSummary;
  } catch {
    return null;
  }
}

export function mergeSummary(initial: SiteSummary, live: SiteSummary): SiteSummary {
  return {
    ...initial,
    ...live,
    stats: { ...initial.stats, ...(live.stats || {}) },
    demo: { ...initial.demo, ...(live.demo || {}) },
    release: live.release || initial.release || null,
    releases: live.releases?.length ? live.releases : initial.releases || [],
    announcements: live.announcements || [],
    maintenance: live.maintenance || initial.maintenance,
  };
}
