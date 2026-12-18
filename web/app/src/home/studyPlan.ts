/* ==========================================================================
   THE PERSONALIZED STUDY PLAN, in TypeScript
   The plan a learner is shown on Home, built from the level check they already
   took - or, when there is nothing to build one from, a provisional plan that
   says so. It is not a curriculum and not a guess: every section offered is one
   that exists in the app, and an assessment plan only uses measured evidence.

   `server/intelligence/study_plan.py` is the same algorithm, written for the
   server and covered by tests; `tests/test_study_plan.py` runs both over the
   same profiles and fails if they disagree, because the plan must not depend
   on which copy of the app answered. The engine's own rules are exercised in
   web/app/test/studyPlan.test.ts, which runs with no browser.

   The plan is one localStorage record, like the level result and the path, so
   it survives a relaunch, syncs with the account through the existing outbox,
   and works in the offline APK where no server exists at all.

   Moved from web/study_plan.js: every rule, string and storage key is the
   same. Storage arrives through a port so the bun test can inject a fake, the
   way web/app/src/review/mastery.ts does.
   ========================================================================== */

export interface PlanStorage {
  read(key: string): string | null;
  write(key: string, value: string): void;
  remove(key: string): void;
}

export interface PlanSkillRow {
  band?: string | null;
  share?: number | null;
  asked?: number;
  [name: string]: unknown;
}

export interface PlanResult {
  overall?: string | null;
  band?: string | null;
  at?: string;
  skills?: Record<string, PlanSkillRow | string | null | undefined>;
  [name: string]: unknown;
}

export interface PlanSectionRef {
  id: string;
  title: string;
}

export interface PlanSection extends PlanSectionRef {
  skills: string[];
  tier: number;
  fallbackOnly?: boolean;
}

export interface StudyPlan {
  v: number;
  type: 'assessment' | 'fallback';
  source: string;
  title: string;
  action: 'start' | 'continue';
  level: string | null;
  at: string;
  created: string;
  user: string;
  sections: PlanSectionRef[];
  fingerprint: string;
  order: string[];
  base: string[];
  assessment_id: string;
  evaluation_version: string;
}

export interface PlanHistory {
  resume?: boolean;
  lessons?: number;
  skills?: Record<string, string | null | undefined>;
  [name: string]: unknown;
}

export interface PlanContext {
  result?: PlanResult | null;
  unavailable?: boolean;
  incomplete?: boolean;
  declared?: string | null;
  history?: PlanHistory;
}

export type PlanKind = 'assessment' | 'unavailable' | 'incomplete' | 'declared' | 'returning' | 'beginner';

export interface StudyPlanApi {
  KEY: string;
  SECTIONS: readonly PlanSection[];
  engineOrder(result: PlanResult | null | undefined): string[];
  build(result: PlanResult | null | undefined): StudyPlan | null;
  fingerprint(result: PlanResult | null | undefined): string;
  fallback(context: PlanContext | null | undefined): StudyPlan | null;
  classify(context: PlanContext | null | undefined): PlanKind;
  ensure(result: PlanResult | null | undefined, user: string, context?: PlanContext | null): StudyPlan | null;
  adopt(raw: unknown, result: PlanResult | null | undefined, user: string): StudyPlan | null;
  refine(result: PlanResult | null | undefined, user: string, force?: boolean): Promise<StudyPlan | null>;
  setOrder(plan: StudyPlan | null | undefined, ids: string[]): StudyPlan | null | undefined;
  clearOrder(plan: StudyPlan | null | undefined): StudyPlan | null | undefined;
  deviceKey(): string;
  current(): StudyPlan | null;
  save(plan: StudyPlan): void;
  clear(): void;
}

export const STUDY_PLAN_KEY = 'fluentify.studyplan.v1';
const DEVICE = 'fluentify.quest.device';
const REFINE_URL = '/api/v1/study-plan';
const BANDS = ['PRE', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const RANK: Record<string, number> = Object.fromEntries(BANDS.map((b, i) => [b, i]));

/* The adult sections by the panel id the page already routes on. `tier` is
   how much English the section assumes: 0 is core practice, 1 adds connected
   text or production, 2 is for a learner who can already read at length. */
const FREE_SECTIONS: PlanSection[] = [
  {id: 'gpanel', title: 'گرامر', skills: ['grammar'], tier: 0},
  {id: 'vpanel', title: 'واژگان', skills: ['vocabulary'], tier: 0},
  {id: 'rdpanel', title: 'راهبردهای خواندن', skills: ['reading'], tier: 0},
  {id: 'lpanel', title: 'شنیداری', skills: ['listening'], tier: 0},
  {id: 'dpanel', title: "انگلیسی امروز", skills: ['vocabulary', 'listening'], tier: 0},
  {id: 'stpanel', title: 'داستان‌های کم‌حجم', skills: ['reading'], tier: 1},
  {id: 'fpanel', title: 'جمله‌ها', skills: ['grammar', 'writing'], tier: 1},
  {id: 'bpanel', title: 'کتاب‌ها', skills: ['reading', 'vocabulary'], tier: 2},
  {id: 'pathpanel', title: 'مسیر یادگیری', skills: [], tier: 0},
  /* Not a lesson: the assessment itself, which an unfinished attempt offers
     to continue and a fallback plan never pretends to replace. */
  {id: 'lvlpanel', title: 'سنجش سطح', skills: [], tier: 0},
  /* The review queue is not a lesson a level check can rank: its items are
     the words the learner saved. It belongs to a provisional plan only. */
  {id: 'rpanel', title: 'مرور', skills: [], tier: 0, fallbackOnly: true},
];
const BY_ID: Record<string, PlanSection> = Object.fromEntries(FREE_SECTIONS.map((s) => [s.id, s]));
const PATH_ID = 'pathpanel';
const ASSESSMENT_ID = 'lvlpanel';

/* Three sections at Pre-A1 and A1: enough to make a week, few enough to
   finish. The ceiling rises with the level because a B2 reader can hold more
   open at once - not because six is a number anyone chose for them. */
const planSize = (rank: number): number => (rank <= 1 ? 3 : rank === 2 ? 4 : rank <= 4 ? 5 : 6);
/* Books open at B2; connected text and production open at A2. */
const tierCeiling = (rank: number): number => (rank <= 1 ? 0 : rank >= 4 ? 2 : 1);

function normalizeBand(band: unknown): string | null {
  if (band == null) return null;
  const text = String(band).trim().toUpperCase().replace(/[-_]/g, '');
  if (text === 'PRE' || text === 'PREA1') return 'PRE';
  return RANK[text] === undefined ? null : text;
}

/* How far behind this skill is, in a sortable number. Two bands behind the
   overall level is a bigger hole than a low share at that level, so the band
   carries the weight and the share breaks the tie. A skill at or above the
   overall band has no deficit: a learner is not behind in something they do
   as well as everything else. */
function deficit(row: unknown, levelRank: number): number | null {
  if (!row || typeof row !== 'object') return null;
  const band = normalizeBand((row as PlanSkillRow).band);
  if (band === null) return null;
  const gap = Math.max(0, levelRank - (RANK[band] ?? 0));
  const share = typeof (row as PlanSkillRow).share === 'number' ? (row as PlanSkillRow).share as number : null;
  const short = share !== null && share < 100 ? 100 - share : 0;
  return gap * 2 + short / 50;
}

interface ScoredSection { section: PlanSection; score: number; order: number }

function scoreSections(result: PlanResult | null | undefined): ScoredSection[] {
  const level = normalizeBand(result && result.overall);
  if (level === null) return [];
  const levelRank = RANK[level] ?? 0;
  const ceiling = tierCeiling(levelRank);
  const skills = (result && result.skills) || {};
  const measured: Record<string, number> = {};
  Object.keys(skills).forEach((name) => {
    const value = deficit(skills[name], levelRank);
    if (value !== null) measured[name] = value;
  });
  const out: ScoredSection[] = [];
  FREE_SECTIONS.forEach((section, order) => {
    if (section.id === PATH_ID || section.id === ASSESSMENT_ID) return;
    if (section.fallbackOnly) return;
    if (section.tier > ceiling) return;
    const behind = section.skills.filter((s) => s in measured).map((s) => measured[s] as number);
    if (!behind.length) return;
    out.push({section, score: Math.max(...behind), order});
  });
  out.sort((a, b) => (b.score - a.score) || (a.order - b.order));
  return out;
}

const pack = (sections: PlanSection[]): PlanSectionRef[] =>
  sections.map((s) => ({id: s.id, title: s.title}));

/* The ordered sections, or null when there is no level to order them by. */
function assemble(result: PlanResult | null | undefined, _order?: unknown): StudyPlan | null {
  void _order;
  const level = normalizeBand(result && result.overall);
  if (level === null) return null;
  const size = planSize(RANK[level] ?? 0);
  const chosen = scoreSections(result)
    .slice(0, Math.max(0, size - 1))
    .map((row) => row.section);
  /* The course is the spine of every plan: it already sits at the learner's
     CEFR level, so it closes the list for everybody. */
  const path = BY_ID[PATH_ID];
  if (path) chosen.push(path);
  const plan: StudyPlan = {
    v: 2, type: 'assessment', source: 'assessment',
    title: 'Personalized Study Plan', action: 'start',
    level, at: String((result && result.at) || ''),
    created: '', user: '', sections: pack(chosen),
    fingerprint: '', order: [], base: [],
    assessment_id: '', evaluation_version: '',
  };
  return plan;
}

/* The fingerprint of a plan as it is shown: its sections in their current
   order. That is what lets a plan the learner reordered be recognised as the
   plan it is, and what a rebuild must not quietly throw away. */
const fingerprintOf = (plan: StudyPlan | null | undefined): string => plan
  ? [plan.type, plan.level].concat(plan.sections.map((s) => s.id)).join('|')
  : '';

const hasHistory = (history: unknown): boolean => {
  const h = (history && typeof history === 'object' ? history : {}) as PlanHistory;
  return !!h.resume || Number(h.lessons || 0) > 0
    || Object.keys(h.skills || {}).length > 0;
};

/* What a declared level is walked in: the sections a learner at that band
   should meet first. A self-declared B2 is pointed at long reading and
   production; an A1 starts with words. */
const DECLARED_ORDER: Record<string, string[]> = {
  PRE: ['vpanel', 'gpanel', 'fpanel', 'lpanel'],
  A1: ['vpanel', 'gpanel', 'fpanel', 'lpanel'],
  A2: ['vpanel', 'gpanel', 'lpanel', 'rdpanel', 'fpanel'],
  B1: ['gpanel', 'rdpanel', 'lpanel', 'fpanel', 'vpanel', 'stpanel'],
  B2: ['rdpanel', 'bpanel', 'fpanel', 'stpanel', 'gpanel', 'vpanel'],
  C1: ['rdpanel', 'bpanel', 'stpanel', 'fpanel', 'gpanel'],
  C2: ['rdpanel', 'bpanel', 'stpanel', 'fpanel', 'gpanel'],
};
const LADDER = ['vpanel', 'gpanel', 'lpanel', 'rdpanel', 'fpanel', 'stpanel',
  'bpanel'];

/* Self-declared: the learner's own choice, used only to choose sections that
   fit that band. It is never reported as a level. */
function declaredSections(level: string): PlanSection[] {
  const rank = RANK[level] ?? 0;
  const ceiling = tierCeiling(rank);
  const count = Math.max(1, planSize(rank) - 1);
  const out: PlanSection[] = [];
  for (const id of (DECLARED_ORDER[level] || LADDER)) {
    const section = BY_ID[id];
    if (!section || section.tier > ceiling) continue;
    out.push(section);
    if (out.length >= count) break;
  }
  return out;
}

const SKILL_SECTION: Record<string, string> = {grammar: 'gpanel', vocabulary: 'vpanel', reading: 'rdpanel',
  listening: 'lpanel', writing: 'fpanel'};

/* The weakest skill a *previous* result named. An old band is evidence of
   what was hard then; it is never presented as the learner's level now. */
function weakestSection(skills: Record<string, string | null | undefined> | undefined): PlanSection | null {
  let best: {key: [number, string]; id: string} | null = null;
  let bestId: string | null = null;
  Object.keys(skills || {}).forEach((name) => {
    const band = normalizeBand(skills?.[name]);
    const id = SKILL_SECTION[name];
    if (band === null || !id) return;
    const key: [number, string] = [RANK[band] ?? 99, name];
    if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && key[1] < best.key[1])) {
      best = {key, id};
      bestId = id;
    }
  });
  return bestId ? (BY_ID[bestId] ?? null) : null;
}

/* What the app can tell about this learner without an assessment. */
function classify(context: PlanContext | null | undefined): PlanKind {
  const ctx = context && typeof context === 'object' ? context : {};
  if (normalizeBand(ctx.result && ctx.result.overall)) return 'assessment';
  if (ctx.unavailable) return 'unavailable';
  if (ctx.incomplete) return 'incomplete';
  if (normalizeBand(ctx.declared)) return 'declared';
  if (hasHistory(ctx.history)) return 'returning';
  return 'beginner';
}

const FALLBACK_TITLES: Record<string, string> = {
  beginner: 'برنامهٔ شروع',
  declared: 'برنامهٔ شروع',
  returning: 'مسیر یادگیری',
  unavailable: 'مسیر یادگیری',
  incomplete: 'مسیر یادگیری',
};

/* A saved plan checked against the registry: a section this build does not
   have is dropped rather than rendered, so an old plan cannot open a panel
   that no longer exists - and a plan with no section left is not a plan. */
function coerce(raw: unknown): StudyPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const type = rec.type === 'fallback' ? 'fallback' : 'assessment';
  const level = type === 'assessment' ? normalizeBand(rec.level) : null;
  if (type === 'assessment' && level === null) return null;
  const seen: Record<string, boolean> = {};
  const sections: PlanSectionRef[] = [];
  (Array.isArray(rec.sections) ? rec.sections : []).forEach((item) => {
    const known = item && typeof item === 'object' ? BY_ID[(item as PlanSectionRef).id] : undefined;
    if (!known || seen[known.id]) return;
    seen[known.id] = true;
    sections.push({id: known.id, title: known.title});
  });
  if (!sections.length) return null;
  /* The order the learner put on this plan. It is kept with the plan it
     applies to, not beside it, so a retake that moves a section or a level
     starts from the evidence order instead of dragging the old order over
     a different plan. */
  const order = Array.isArray(rec.order)
    ? [...new Set(rec.order.map(String))].filter((id) => BY_ID[id])
    : [];
  /* The order the evidence gave, kept while the learner has an order of
     their own: it is what "use the evidence order" restores. Without it
     there is nothing to go back to, because the plan record itself carries
     the learner's order. */
  const base = Array.isArray(rec.base)
    ? [...new Set(rec.base.map(String))].filter((id) => BY_ID[id])
    : [];
  return {
    v: 2, type, source: String(rec.source || type), level,
    title: String(rec.title || ''),
    action: rec.action === 'continue' ? 'continue' : 'start',
    at: String(rec.at || ''), created: String(rec.created || ''),
    user: String(rec.user || ''), sections,
    fingerprint: String(rec.fingerprint || ''),
    order: order.length === sections.length ? order : [],
    base: base.length === sections.length ? base : [],
    /* Kept so the card knows which evaluation produced it, and so a plan the
       server wrote is still identifiable after a relaunch. */
    assessment_id: String(rec.assessment_id || ''),
    evaluation_version: String(rec.evaluation_version || ''),
  };
}

/* Which evaluation a plan belongs to. A plan is not about a learner in
   general, it is about one result: two spellings of "the current plan" are
   what lets a late answer about an old check be written over a new one, or
   leave a plan in storage that no result can claim. */
function sameEvaluation(plan: unknown, result: unknown): boolean {
  if (!plan || typeof plan !== 'object') return false;
  const p = plan as StudyPlan;
  if (p.type !== 'assessment') return false;
  const r = (result && typeof result === 'object' ? result : {}) as PlanResult;
  const level = normalizeBand(r.overall);
  if (!level || normalizeBand(p.level) !== level) return false;
  const at = String(r.at || '');
  return at !== '' && String(p.at || '') === at;
}

/** The one engine object. The page's copy is created with the real storage;
 *  the bun test creates its own with a fake one. */
export function createStudyPlan(storage: PlanStorage): StudyPlanApi {
  let askedFor = '';

  const read = (): unknown => {
    try {
      const raw = storage.read(STUDY_PLAN_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  };
  const write = (value: unknown): void => {
    try { storage.write(STUDY_PLAN_KEY, JSON.stringify(value)); } catch { /* private mode */ }
  };

  function fallback(context: PlanContext | null | undefined): StudyPlan | null {
    const kind = classify(context);
    if (kind === 'assessment') return null;
    const ctx = context || {};
    const history = ctx.history && typeof ctx.history === 'object' ? ctx.history : {};
    let chosen: (PlanSection | undefined)[];
    if (kind === 'incomplete') {
      /* The paper is half-written: the honest next step is finishing it, not a
         plan built from the answers that are missing. */
      chosen = [BY_ID[ASSESSMENT_ID]];
    } else if (kind === 'beginner') {
      /* Words, then the grammar that holds a sentence together, then the
         sentences themselves. Three, because a beginner finishes three. */
      chosen = [BY_ID.vpanel, BY_ID.gpanel, BY_ID.fpanel];
    } else if (kind === 'declared') {
      chosen = declaredSections(normalizeBand(ctx.declared) as string);
      chosen.push(BY_ID[PATH_ID]);
    } else {
      /* Returning or unreadable result: pick up the course they were on, the
         skill a past result found hard, and the review their own words feed. */
      if (history.resume || Number(history.lessons || 0) > 0) chosen = [BY_ID[PATH_ID]];
      else chosen = [];
      const weak = weakestSection(history.skills);
      if (weak) chosen.push(weak);
      chosen.push(BY_ID.rpanel);
    }
    const seen: Record<string, boolean> = {};
    const sections: PlanSection[] = [];
    chosen.forEach((s) => {
      if (!s || seen[s.id]) return;
      seen[s.id] = true;
      sections.push(s);
    });
    const plan: StudyPlan = {
      v: 2, type: 'fallback', source: kind,
      title: FALLBACK_TITLES[kind] || 'مسیر یادگیری',
      action: kind === 'incomplete' ? 'continue' : 'start',
      level: null,
      at: '', created: '', user: '',
      sections: pack(sections),
      fingerprint: '', order: [], base: [],
      assessment_id: '', evaluation_version: '',
    };
    plan.fingerprint = [plan.type, plan.source,
      normalizeBand(ctx.declared) || ''].concat(sections.map((s) => s.id)).join('|');
    return plan;
  }

  /* The order the engine itself computed: the weakest measured section first,
     then the rest by how much they are behind, ties by the section's place in
     the registry. This is what the learner starts from, and what a plan without
     a manual order falls back to. */
  function engineOrder(result: PlanResult | null | undefined): string[] {
    const plan = assemble(result);
    return plan ? plan.sections.map((s) => s.id) : [];
  }

  function fingerprint(result: PlanResult | null | undefined): string {
    return fingerprintOf(assemble(result));
  }

  function build(result: PlanResult | null | undefined): StudyPlan | null {
    const plan = assemble(result);
    if (!plan) return null;
    plan.fingerprint = fingerprintOf(plan);
    return plan;
  }

  /* The order the learner put on a plan, written to the plan itself. It is
     only written when it is a real reordering: the same order is a no-op, and
     a section the plan does not have is dropped rather than carried along.
     Nothing is reordered that the learner did not move. */
  function setOrder(plan: StudyPlan | null | undefined, ids: string[]): StudyPlan | null | undefined {
    if (!plan || !plan.sections) return plan;
    const valid = plan.sections.map((s) => s.id);
    if (!Array.isArray(ids) || ids.length !== valid.length) return plan;
    if (ids.some((id) => !valid.includes(id))) return plan;
    if (ids.every((id, i) => id === valid[i])) {
      plan.order = [];
      plan.base = [];
      return plan;
    }
    /* The first move records the order the evidence gave, so the card can
       always offer a way back to it. */
    if (!plan.base || plan.base.length !== valid.length) plan.base = valid.slice();
    const byId: Record<string, PlanSectionRef> = Object.fromEntries(plan.sections.map((s) => [s.id, s]));
    plan.order = ids.slice();
    plan.sections = ids.map((id) => byId[id]).filter((s): s is PlanSectionRef => !!s);
    plan.fingerprint = fingerprintOf(plan);
    write(plan);
    return plan;
  }

  /* Is this saved plan the plan for this result? Yes when it belongs to the
     same evaluation: a retake or a restored result is a new plan even when the
     sections look alike, and the plan of one evaluation is the plan whoever
     wrote it. Neither the order nor the set of sections is compared on
     purpose - a plan the learner reordered is the same plan under another
     order, and a plan the server wrote may carry a shorter list than the
     deterministic one - so comparing them would rebuild over both. */
  const isSamePlan = (saved: StudyPlan, fresh: StudyPlan, ctx: PlanContext): boolean => {
    if (!saved || !fresh) return false;
    if (saved.fingerprint === fresh.fingerprint) return true;
    return fresh.type === 'assessment' && sameEvaluation(saved, ctx.result);
  };

  /* Put the plan back in the order the evidence gave, and forget the order
     the learner chose. The plan record itself carries their order, so this is
     the only thing that can undo it - dropping the `order` field alone would
     leave the rows where they were. */
  function clearOrder(plan: StudyPlan | null | undefined): StudyPlan | null | undefined {
    if (!plan || !plan.sections) return plan;
    const base = Array.isArray(plan.base) ? plan.base.slice() : [];
    plan.order = [];
    plan.base = [];
    if (base.length === plan.sections.length) {
      const byId: Record<string, PlanSectionRef> = Object.fromEntries(plan.sections.map((s) => [s.id, s]));
      const back = base.map((id) => byId[id]).filter((s): s is PlanSectionRef => !!s);
      if (back.length === plan.sections.length) plan.sections = back;
    }
    plan.fingerprint = fingerprintOf(plan);
    write(plan);
    return plan;
  }

  /* The plan to show, and whether it had to be written. An untouched result
     keeps its saved plan and its creation date, so the date on the card means
     what it says; a new level, or the same level with different holes,
     replaces it. A finished assessment also replaces a provisional plan,
     because the two never share a fingerprint.

     "The same plan" is judged by its contents and its evaluation, not by its
     fingerprint alone: a plan the learner has reordered has the same
     contents under a different order, and its fingerprint has moved with it.
     Comparing the two fingerprints as if they had to be equal would read a
     reordering as a new plan and throw the order away on the next paint. */
  function ensure(result: PlanResult | null | undefined, user: string, context?: PlanContext | null): StudyPlan | null {
    const ctx: PlanContext = Object.assign({}, context || {}, {result: result || null});
    const fresh = classify(ctx) === 'assessment' ? build(result) : fallback(ctx);
    if (!fresh) return null;
    fresh.user = String(user || '');
    const saved = coerce(read());
    if (saved && saved.user === fresh.user && saved.fingerprint === fresh.fingerprint) {
      return saved;
    }
    /* The plan saved for this exact evaluation is the plan, whoever wrote it.
       Rebuilding the deterministic one here would overwrite a server order on
       every render, which is the only way the two writers could disagree. */
    if (saved && saved.user === fresh.user && isSamePlan(saved, fresh, ctx)) {
      /* A plan the learner has reordered is still the plan of this
         evaluation. Rebuilding it here would put the evidence order back on
         top of the order they chose, which is the one thing the card must
         never do. */
      return saved;
    }
    fresh.created = new Date().toISOString();
    write(fresh);
    return fresh;
  }

  /* The install key the page already syncs quests with. No account, no new
     identifier: the same anonymous key the learner's device has been using. */
  function deviceKey(): string {
    let key = '';
    try { key = storage.read(DEVICE) || ''; } catch { key = ''; }
    if (/^[A-Za-z0-9_-]{8,64}$/.test(key)) return key;
    const a = new Uint8Array(12);
    const cryptoObj = (globalThis as {crypto?: Crypto}).crypto;
    if (cryptoObj && cryptoObj.getRandomValues) cryptoObj.getRandomValues(a);
    else for (let i = 0; i < a.length; i += 1) a[i] = Math.floor(Math.random() * 256);
    key = Array.from(a).map((x) => x.toString(16).padStart(2, '0')).join('');
    try { storage.write(DEVICE, key); } catch { /* private mode */ }
    return key;
  }

  /* A plan that arrived from the server, checked here as well as there: the
     level must be the one this result measured, the type must be a scored
     plan, and every section must exist in this build. Anything else is
     ignored, and the local plan stays. */
  function adopt(raw: unknown, result: PlanResult | null | undefined, user: string): StudyPlan | null {
    if (!sameEvaluation(raw, result)) return null;
    const saved = coerce(read());
    /* The stored record must be the one this evaluation already owns. If a
       retake finished while this answer was in flight, the stored plan is for
       the newer result and this older answer is dropped - and if there is no
       record to replace, adopting would create a plan out of nothing. */
    if (!saved || !sameEvaluation(saved, result)
        || saved.user !== String(user || '')) {
      return null;
    }
    const clean = coerce(raw);
    if (!clean) return null;
    const rawRec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    clean.created = String(rawRec.created || '') || new Date().toISOString();
    clean.user = String(user || '');
    write(clean);
    return clean;
  }

  /* Ask the server's planner once per assessment. The page is offline-first
     and ships in the APK, so every path out of here fails quietly into the
     plan the local engine already wrote; nothing waits on this. */
  async function refine(result: PlanResult | null | undefined, user: string, force?: boolean): Promise<StudyPlan | null> {
    const level = normalizeBand(result && result.overall);
    if (!level) return null;
    if (typeof location === 'undefined' || location.protocol === 'file:') return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    const key = deviceKey();
    if (!key) return null;
    if (force) askedFor = '';
    const stamp = String(result?.at || '') + '|' + level;
    if (askedFor === stamp) return null;
    askedFor = stamp;
    try {
      const r = await fetch(REFINE_URL, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({k: key, result: result}),
        credentials: 'same-origin',
      });
      if (!r.ok) return null;
      const data = await r.json() as {data?: {plan?: unknown}};
      const plan = data && data.data ? data.data.plan : null;
      return adopt(plan, result, user);
    } catch {
      return null;
    }
  }

  return {KEY: STUDY_PLAN_KEY, SECTIONS: FREE_SECTIONS, engineOrder, build, fingerprint, fallback, classify,
    ensure, adopt, refine, setOrder, clearOrder, deviceKey,
    current: () => coerce(read()),
    save: (plan) => write(plan),
    clear: () => { try { storage.remove(STUDY_PLAN_KEY); } catch { /* private */ } }};
}
