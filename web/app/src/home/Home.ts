/* ==========================================================================
   HOME — the adult dashboard, and Chat as its own view, in TypeScript
   Every figure is read from a store the learner already writes: the level
   check, path.json progress, story marks,
   accuracy. Nothing here is generated, sampled or inferred from a page view.

   Moved whole from web/home.js (+ web/home.terms.js, web/app/src/home/terms.ts,
   and web/study_plan.js, web/app/src/home/studyPlan.ts). The panel markup, ids,
   classes, CSS and storage keys are unchanged; the page doors arrive through
   HomePorts (web/app/src/home/types.ts), resolved lazily in webapp.py.
   ========================================================================== */
import { HomeTerms, tierFor, faFor as termFaFor, hintFor as termHintFor, type HomeTier } from './terms';
import type { StudyPlan as StudyPlanRecord, StudyPlanApi } from './studyPlan';
import { achievements as badgeList, badgeHTML } from './badges';
import type { HomePorts, GrammarRow, PathSummary, WeeklySummary } from './types';
import type { StoryCatalogRow } from '../reading/types';
import type { MasteryApi } from '../review/mastery';

export interface HomeApi {
  init(): void;
  open(): void;
  openChat(): void;
  refresh(force?: boolean): Promise<HomeData | null>;
  start(rec: Recommendation | null | undefined): void;
  behindGate(up: boolean): void;
}

interface LevelState {
  result: LevelResult | null;
  unusable: boolean;
  history: LevelResult[];
  overall: string | null;
  rank: number;
}

interface LevelResult {
  overall?: string;
  band?: string;
  at?: string;
  right?: number;
  total?: number;
  skills?: Record<string, PlanResultSkill | undefined>;
  practice?: {speaking?: {rated?: number}};
  [name: string]: unknown;
}

interface PlanResultSkill {
  band?: string | null;
  share?: number | null;
  asked?: number;
  marks?: {text?: string}[];
  total?: number;
  [name: string]: unknown;
}

interface SkillRow {
  id: string;
  label: string;
  panel: string;
  band: string | null;
  share: number | null;
  state: string;
  note: string;
  noteFa?: string;
  improved: boolean;
}

type RecAction =
  | {type: 'panel'; panel: string; start?: boolean}
  | {type: 'grammar'; id: string}
  | {type: 'story'; id: string}
  | {type: 'path'};

interface Recommendation {
  skill: string;
  title: string;
  why: string;
  whyFa?: string;
  action: RecAction;
  cta: string;
  meta: string[];
}

interface HomeData {
  path: PathSummary | null;
  level: LevelState;
  skills: SkillRow[];
  rec: Recommendation;
  weekly: WeeklySummary | null;
  mastery: number;
  streak: {current: number; best: number};
  week: WeekStats;
  goal: {minutes: number};
  study: {total: number; today: number; streak: number};
  activity: Set<string>;
  last: {panel: string; en: string; fa: string; title: string; titleFa: string} | null;
  due: number;
}

interface WeekStats {
  active: number;
  lessons: number;
  keys: string[];
  week: Date[];
}

type PlanHost = HTMLDivElement & {_plan?: StudyPlanRecord | null};

export function createHome(ports: HomePorts, studyPlan: StudyPlanApi, masteryApi: () => MasteryApi | undefined): HomeApi {
  const GOAL_KEY = 'fluentify.home.goal.v1';
  const LEVEL_KEY = 'fluentify.level.v2.result';
  const HISTORY_KEY = 'fluentify.level.v2.history';
  /* One flag per session, not per visit: the plan asks to be looked at once,
     and after that it waits behind the Home control like every other section.
     It lives in sessionStorage so a relaunch shows it again, and it is never
     written into the plan itself - closing the card must not lose the plan. */
  const SEEN_KEY = 'fluentify.studyplan.seen';
  const ACCOUNT_KEY = 'fluentify.auth.account';
  const BANDS = ['PRE', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const RANK = Object.fromEntries(BANDS.map((b, i) => [b, i]));
  const CACHE_MS = 15000;

  let lastRender = 0;
  let busy: Promise<HomeData | null> | null = null;
  let editingGoal = false;
  let lastData: HomeData | null = null;
  let phase4Data: any = null;
  let phase4Loading = false;
  /* The fingerprint of the plan this session has already put on screen. A
     retake that changes the plan is worth opening again; a repaint of the same
     one is not. */
  let shownPlan: string | null = null;
  /* The order the learner put on the current plan. It is kept here, not in the
     plan: dragging is an act on the screen, and the order it produces is what
     gets written to the plan when they are done. */
  let manualOrder: {fingerprint: string; ids: string[]} | null = null;
  /* The section in the learner's hand, if any. It is picked up with a tap and
     put down with a tap: there is no drag, because a drag on a phone fights
     the list's own scrolling and a row that must be held and steered is a row
     people drop in the wrong place. */
  let pickedId: string | null = null;
  const handlers = new WeakSet();

  /* ---- how much Persian this learner needs ------------------------------
     The level check the learner has already sat decides it; nothing here
     measures anybody. `tier` is set once per render, so every card in one
     dashboard shows the same amount of help - a page where the morning card
     says the Persian and the evening one does not is worse than either. */
  let tier: HomeTier = 'balanced';
  const setTier = (band: string | null | undefined): void => { tier = tierFor(band); };

  /* One Persian line, with the two attributes that make it a Persian line.
     Without dir and lang a browser lays Arabic script out by the first strong
     character around it and the full stop lands on the wrong side; the class
     adds unicode-bidi: isolate so an English word inside the line stays put. */
  function faLine(text: string | null | undefined, cls?: string, tag?: string): string {
    if (!text) return '';
    const t = tag || 'span';
    return '<' + t + ' class="hfa' + (cls ? ' ' + cls : '') +
      '" dir="rtl" lang="fa">' + esc(text) + '</' + t + '>';
  }

  const faFor = (key: string): string => termFaFor(key, tier);
  const hintFor = (key: string): string => termHintFor(key, tier);


  const esc = (s: unknown): string => String(s == null ? '' : s)
    .replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'} as Record<string, string>)[c] ?? c);
  const body = (): HTMLElement | null => document.getElementById('hbody');
  const read = <T,>(k: string, d: T): T => {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }
    catch { return d; }
  };
  const write = (k: string, v: unknown): void => {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ }
  };
  const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));
  const bandName = (b: string | null | undefined): string => String(b || '').toUpperCase() === 'PRE' ? 'Pre-A1' : String(b || '');
  const rankOf = (b: string | null | undefined): number => RANK[String(b || '').toUpperCase()] ?? -1;
  const pad = (n: number): string => String(n).padStart(2, '0');
  const keyOf = (d: Date): string => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const dateOfKey = (k: string): Date => {
    const p = String(k || '').split('-').map(Number);
    return new Date(p[0] ?? 0, (p[1] ?? 1) - 1, p[2]);
  };
  const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const todayKey = (): string => keyOf(new Date());
  const shortDate = (iso: string | null | undefined): string => {
    const d = iso ? new Date(iso) : null;
    if (!d || Number.isNaN(d.getTime())) return 'بدون تاریخ';
    return d.toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
  };
  const minutesText = (n: number): string => n ? n + ' دقیقه' : 'کوتاه';

  /* ---- the goal is the one thing Home owns: a target, not a record ------
     It is a length of time a day, not a number of days a week: five, ten,
     fifteen, thirty minutes or an hour. The account page writes the same key,
     so the two cannot disagree about it. */
  const GOAL_MINUTES = [5, 10, 15, 30, 60];

  function goal(): {minutes: number} {
    const raw = read<{minutes?: number} | null>(GOAL_KEY, null) || {};
    const n = Number(raw.minutes);
    return {minutes: GOAL_MINUTES.indexOf(n) >= 0 ? n : 10};
  }

  function goalLabel(m: number): string {
    return m === 60 ? 'یک ساعت' : m + ' دقیقه';
  }

  function accountName(): string {
    const a = read<{name?: string} | null>(ACCOUNT_KEY, null) || {};
    const name = String((a as {name?: string}).name || '').trim();
    return name ? (name.split(/\s+/)[0] ?? 'شما') : 'شما';
  }

  /* ---- activity: dated evidence only ----------------------------------- */
  function activity(): Set<string> {
    const dates = new Set<string>();
    const path = lastData && lastData.path;
    ((path && path.lessons) || []).forEach((r) => {
      if (r.at) dates.add(keyOf(new Date(r.at)));
    });
    const history = read<LevelResult[]>(HISTORY_KEY, []);
    (Array.isArray(history) ? history : []).forEach((h) => {
      const at = h && h.at ? new Date(h.at) : null;
      if (at && !Number.isNaN(at.getTime())) dates.add(keyOf(at));
    });
    return dates;
  }

  function streak(dates: Set<string>): {current: number; best: number} {
    const today = new Date();
    let at = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (!dates.has(keyOf(at))) at = addDays(at, -1);
    let current = 0;
    while (dates.has(keyOf(at)) && current < 4000) {
      current += 1;
      at = addDays(at, -1);
    }
    let best = 0;
    const sorted = [...dates].sort();
    let run = 0;
    let prev: Date | null = null;
    sorted.forEach((k) => {
      const d = dateOfKey(k);
      run = prev && (d.getTime() - prev.getTime()) === 86400000 ? run + 1 : 1;
      if (run > best) best = run;
      prev = d;
    });
    return {current, best};
  }

  function weekDates(): Date[] {
    const out: Date[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i -= 1) out.push(addDays(now, -i));
    return out;
  }

  function weekStats(dates: Set<string>): WeekStats {
    const week = weekDates();
    const keys = week.map(keyOf);
    const active = keys.filter((k) => dates.has(k)).length;
    const path = lastData && lastData.path;
    const lessons = ((path && path.lessons) || [])
      .filter((r) => r.at && keys.indexOf(keyOf(new Date(r.at))) >= 0).length;
    return {active, lessons, keys, week};
  }

  /* ---- level + skills --------------------------------------------------- */
  function levelState(): LevelState {
    let raw: string | null = null;
    try { raw = localStorage.getItem(LEVEL_KEY); } catch { raw = null; }
    const result = read<LevelResult | null>(LEVEL_KEY, null);
    const history = read<LevelResult[]>(HISTORY_KEY, []);
    const overall = result && (result.overall || result.band) || null;
    /* A record that is there and cannot be read is not the same as no record:
       it is reported as unavailable, so the plan says "provisional" instead of
       pretending the learner never sat the check. */
    return {
      result, unusable: !!raw && !overall,
      history: Array.isArray(history) ? history : [],
      overall, rank: rankOf(overall),
    };
  }

  /* Home reads one number from the review ledger: how many items it holds,
     which is what the badges count against their goals. Nothing else from the
     schedule is shown here, so nothing else is measured. */
  function masteryTotal(): number {
    try {
      const api = masteryApi();
      if (!api || !api.stats) return 0;
      return api.stats(api.read(), api.keyOf(new Date())).total;
    } catch {
      return 0;
    }
  }

  function reviewDue(): number {
    try {
      const api = masteryApi();
      if (!api || !api.stats) return 0;
      return api.stats(api.read(), api.keyOf(new Date())).due;
    } catch {
      return 0;
    }
  }

  const LAST_LABELS: Record<string, [string, string]> = {
    lpanel: ['Listen', 'شنیدن'], vpanel: ['Vocabulary', 'واژگان'],
    gpanel: ['Grammar', 'دستور زبان'], fpanel: ['Say', 'گفتن'],
    rdpanel: ['Reading', 'خواندن'], stpanel: ['Stories', 'داستان'],
    bpanel: ['Books', 'کتاب‌ها'], dpanel: ['Today', 'لغت امروز'],
    rpanel: ['Review', 'مرور'], pathpanel: ['Learning path', 'مسیر یادگیری'],
    lvlpanel: ['Level check', 'سنجش سطح'],
  };

  /* The last study section the learner opened, written by Panels.set. */
  function lastOpened(): HomeData['last'] {
    try {
      const raw = localStorage.getItem('fluentify.last.section.v1');
      if (!raw) return null;
      const rec = JSON.parse(raw) || {};
      const panel = String(rec.panel || '');
      if (!panel || panel === 'hpanel') return null;
      const lab = LAST_LABELS[panel];
      const en = String(rec.en || (lab ? lab[0] : panel));
      const fa = String(rec.fa || (lab ? lab[1] : panel));
      const title = String(rec.title_en || rec.title_fa || '');
      return {panel, en, fa, title, titleFa: String(rec.title_fa || '')};
    } catch {
      return null;
    }
  }

  function skillRows(level: LevelState): SkillRow[] {
    const res = level.result || {};
    const skills = res.skills || {};
    const previous: Record<string, PlanResultSkill | undefined> = level.history.length > 1 ? ((level.history[1]?.skills || {}) as Record<string, PlanResultSkill | undefined>) : {};
    const rows: SkillRow[] = [];
    const add = (id: string, label: string, panel: string, band: string | null, share: number | null, state: string, note: string, improved?: boolean, noteFa?: string): void => {
      rows.push({id, label, panel, band: band || null, share: share == null ? null : share,
        state, note, noteFa, improved: !!improved});
    };
    const objective: [string, string, string][] = [
      ['grammar', 'گرامر', 'gpanel'],
      ['vocabulary', 'واژگان', 'vpanel'],
      ['reading', 'خواندن', 'rdpanel'],
      ['listening', 'شنیداری', 'lpanel'],
    ];
    objective.forEach(([id, label, panel]) => {
      const s = skills[id];
      if (!s || !s.asked) {
        add(id, label, panel, null, null, 'none', 'در سنجش اخیر پرسیده نشد', false, HomeTerms.get('note.skillNotAsked').fa);
        return;
      }
      const gain = previous[id] && level.overall &&
        rankOf(s.band) > rankOf(previous[id] as unknown as string);
      add(id, label, panel, s.band ?? null, s.share ?? null,
        s.band ? 'assessed' : 'none',
        s.band ? '{share}% از بانک · {n} پرسش پرسیده شد.'
          : '{n} پاسخ داده شد · سطح هنوز مشخص نیست.',
        !!gain, s.band
          ? HomeTerms.get('note.skillAsked').fa.replace('{share}', String(s.share || 0)).replace('{n}', String(s.asked))
          : HomeTerms.get('note.skillUnsettled').fa.replace('{n}', String(s.asked)));
    });

    /* Writing is rubric-marked only when text was actually written. A blank
       writing section is not evidence of anything. */
    const writing = skills.writing;
    const written = writing && Array.isArray(writing.marks) &&
      writing.marks.filter((m) => String(m.text || '').trim()).length;
    if (written) {
      add('writing', 'نوشتن', 'pathpanel', writing.band || null,
        writing.total ? (writing.share ?? null) : null, 'practice',
        'با معیار سنجیده شد · {n} تکلیف نوشتاری.',
        !!(previous.writing && writing.band && rankOf(writing.band) > rankOf(previous.writing as unknown as string)),
        HomeTerms.get('note.skillWritten').fa.replace('{n}', String(written)));
    } else {
      add('writing', 'نوشتن', 'pathpanel', null, null, 'none',
        'در آخرین سنجش تکلیف نوشتاری نبود.', false, HomeTerms.get('note.skillNoWritten').fa);
    }

    /* Speaking is a rating against a rubric, not a CEFR band. Say so. */
    const speaking = res.practice && res.practice.speaking;
    if (speaking && speaking.rated) {
      add('speaking', 'گفتاری', 'fpanel', null, null, 'practice',
        '{n} تکلیف گفتاری با خودارزیابی انجام شد.', false,
        HomeTerms.get('note.skillSpoken').fa.replace('{n}', String(speaking.rated)));
    } else {
      add('speaking', 'گفتاری', 'fpanel', null, null, 'none',
        'سنجیده نشد · فقط خودارزیابی.', false, HomeTerms.get('note.skillNoSpoken').fa);
    }
    return rows;
  }

  /* ---- recommendation --------------------------------------------------- */
  function findGrammar(level: LevelState, grammar: GrammarRow[]): GrammarRow | null {
    const want = Math.max(0, level.rank);
    const open = grammar.filter((t) => !ports.grammarDone(t.id));
    const near = open.filter((t) => rankOf(t.level) <= want);
    const pool = near.length ? near : open;
    pool.sort((a, b) => (rankOf(b.level) - rankOf(a.level)) ||
      String(a.title_en).localeCompare(String(b.title_en)));
    return pool[0] || null;
  }

  function storyFor(band: string | null | undefined, stories: StoryCatalogRow[]): StoryCatalogRow | null {
    const map: Record<string, string[]> = {PRE: ['VE', 'E'], A1: ['VE', 'E'], A2: ['E', 'M'],
      B1: ['M'], B2: ['H', 'M'], C1: ['VH', 'H'], C2: ['VH']};
    const wants = map[String(band || '').toUpperCase()] || ['VE', 'E', 'M'];
    const scored = stories.map((s) => {
      const i = wants.indexOf(s.level);
      return {s, score: i < 0 ? 9 : i};
    }).sort((a, b) => a.score - b.score || a.s.title_en.localeCompare(b.s.title_en));
    return scored.length ? (scored[0]?.s ?? null) : null;
  }

  function recommend(level: LevelState, path: PathSummary | null, skills: SkillRow[], aux: {grammar: GrammarRow[]; stories: StoryCatalogRow[]}): Recommendation {
    const checked = skills.filter((s) => s.state === 'assessed' && s.band);
    if (!level.result) {
      return {
        skill: 'starting point', title: 'سطحت را در پنج دقیقه پیدا کن',
        /* No paragraph: the card already says what the check is for, and the
           next line of it is the button that starts one. */
        why: '',
        action: {type: 'panel' as const, panel: 'lvlpanel', start: true}, cta: 'انجام سنجش سطح',
        meta: ['حدود پنج دقیقه', 'بدون آمادگی قبلی'],
      };
    }
    const weak = checked.slice().sort((a, b) => (a.share ?? 100) - (b.share ?? 100))[0];
    if (weak && weak.id === 'grammar') {
      const t = findGrammar(level, aux.grammar);
      if (t) return {
        skill: 'grammar', title: t.title_en,
        why: 'در آخرین سنجش، گرامر در سطح ' + bandName(weak.band) +
          ' بود (' + (weak.share || 0) + '% از بانک). این درس هم‌سطح یا پایین‌تر از سطح توست؛ قدم بعدی است، نه پرش.',
        whyFa: HomeTerms.get('note.recGrammar').fa.replace('{band}', bandName(weak.band)).replace('{share}', String(weak.share || 0)),
        action: {type: 'grammar' as const, id: t.id}, cta: 'باز کردن درس',
        meta: [t.level, minutesText(t.minutes), 'کامل نشده است'],
      };
    }
    if (weak && weak.id === 'vocabulary') {
      return {
        skill: 'vocabulary', title: 'یک مجموعه واژه بساز که دوباره با آن روبه‌رو می‌شوی',
        why: 'واژگان در آخرین سنجش پایین‌ترین بخش بود. واژه‌ها بر اساس سطح گروه‌بندی می‌شوند و آن‌هایی که ذخیره می‌کنی در مرور می‌مانند.',
        whyFa: HomeTerms.get('note.recVocab').fa,
        action: {type: 'panel' as const, panel: 'vpanel'}, cta: 'باز کردن واژگان',
        meta: [bandName(weak.band), 'فهرست واژه‌ها'],
      };
    }
    if (weak && weak.id === 'reading') {
      const s = storyFor(weak.band, aux.stories);
      if (s) return {
        skill: 'reading', title: s.title_en,
        why: 'خواندن در آخرین سنجش ' + bandName(weak.band) + ' بود. این داستان نزدیک‌ترین سطح به توست و سه مجموعه پرسش دارد، پس خواندنت سنجیده می‌شود نه فرض.',
        whyFa: HomeTerms.get('note.recReading').fa.replace('{band}', bandName(weak.band)),
        action: {type: 'story' as const, id: s.id}, cta: 'خواندن داستان',
        meta: [s.level, minutesText(s.minutes), 'همراه با پرسش‌ها'],
      };
    }
    if (weak && weak.id === 'listening') {
      return {
        skill: 'listening', title: 'گوشت را در سطح ' + bandName(weak.band) + ' تربیت کن',
        why: 'شنیدن در آخرین سنجش پایین‌ترین بخش بود (' + (weak.share || 0) +
          '% از بانک). این تمرین با مکالمه‌های واقعی در سطح تو شروع می‌شود و متن مکالمه بعد از شنیدن اول در دسترس است.',
        whyFa: HomeTerms.get('note.recListening').fa.replace('{share}', String(weak.share || 0)),
        action: {type: 'panel' as const, panel: 'lpanel'}, cta: 'باز کردن شنیداری',
        meta: [bandName(weak.band), 'صوت + متن مکالمه'],
      };
    }
    if (weak && weak.id === 'writing') {
      if (path && path.resume) return {
        skill: 'writing', title: path.resume.title,
        why: 'نوشتن با معیار در سطح ' + bandName(weak.band) +
          ' سنجیده شد. این درس تمرین نوشتاری دارد؛ تنها تمرینی که شاهد نوشتاری می‌سازد.',
        whyFa: HomeTerms.get('note.recWriting').fa.replace('{band}', bandName(weak.band)),
        action: {type: 'path' as const}, cta: 'ادامهٔ درس',
        meta: [path.resume.levelLabel, 'همراه با تمرین نوشتن'],
      };
    }
    /* No weak area is claimable: the next honest step is the course. */
    if (path && path.resume) {
      return {
        skill: 'your course', title: path.resume.title,
        why: checked.length
          ? 'هیچ بخشی به‌وضوح عقب نیست. در سطح ' +
            (path.resume.levelLabel || bandName(level.overall)) +
            ' ادامه بده؛ درس بعدی در مسیر شماست که هنوز رد نشده است.'
          : 'سنجش کامل است. در سطح ' +
            (path.resume.levelLabel || bandName(level.overall)) + ' ادامه بده.',
        whyFa: HomeTerms.get('note.recCourse').fa.replace('{band}', path.resume.levelLabel || bandName(level.overall)),
        action: {type: 'path' as const}, cta: 'ادامهٔ یادگیری',
        meta: [path.resume.levelLabel, path.resume.done + ' از ' + path.resume.total + ' درس'],
      };
    }
    const t = findGrammar(level, aux.grammar);
    if (t) return {
      skill: 'next step', title: t.title_en,
      why: 'یک درس کوتاه در سطح شما که هنوز کامل نشده است.',
      whyFa: HomeTerms.get('note.recStep').fa,
      action: {type: 'grammar' as const, id: t.id}, cta: 'باز کردن درس',
      meta: [t.level, minutesText(t.minutes)],
    };
    return {
      skill: 'next step', title: 'باز کردن سنجش سطح',
      why: 'هنوز درس آماده‌ای نیست. سنجش سطح جایت را مشخص می‌کند و مسیر را باز می‌کند.',
      whyFa: HomeTerms.get('note.recReady').fa,
      action: {type: 'panel' as const, panel: 'lvlpanel', start: true}, cta: 'انجام سنجش سطح',
      meta: ['حدود پنج دقیقه'],
    };
  }

  /* ---- small renderers -------------------------------------------------- */
  const ICON = {
    week: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.4V9.2M9.3 19.4V5.4M14.7 19.4v-6.2M20 19.4V7.2"/><path d="M3 21h18"/></svg>',
    skills: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 19.4h15.2"/><path d="M6.4 15.6v-4.2M11 15.6V7.6M15.6 15.6v-3M20.2 15.6V4.6"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4Z"/><path d="M19 16.5 19.7 19l2.3.7-2.3.8L19 23l-.7-2.5-2.3-.8 2.3-.7Z"/></svg>',
    plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="4.4" width="16.8" height="15.2" rx="3"/><path d="M7.4 9h9.2M7.4 12.4h9.2M7.4 15.8h5.4"/></svg>',
  };

  /* Every card is named twice: the English title the section is known by, and
     the Persian name under it. The learner is Iranian, the dashboard is in
     English on purpose, and a Persian line that says what the card is removes
     one guess without turning the page into a translation. */
  /* A card heading is the title and its Persian meaning. The English line that
     used to sit under it either counted what the card's body already lists or
     described the card again; both cost a row and told a learner nothing new. */
  /* A card heading: the English name the section is known by, its Persian
     under it, and - where the English name does not say what the card is for -
     a ? that opens one line saying exactly that. The dictionary decides what
     appears, so `head('skills', ...)` cannot print a different Persian from the
     one the skill rows print. */
  function head(key: string, icon: string, action?: string): string {
    const term = HomeTerms.get(key);
    const hint = hintFor(key);
    /* Home is fully Persian like Account: the Persian name leads, the English
       name stays small underneath, and the ? opens the Persian explanation. */
    return '<div class="hhead"><span class="hicon" aria-hidden="true">' + icon +
      '</span><div class="hhead-txt"><h3 lang="fa">' + esc(term.fa) +
      (hint ? ' <button type="button" class="hhelp-btn" data-help="' + key +
        '" aria-expanded="false" aria-controls="hhelp-' + key +
        '" aria-label="راهنمای ' + esc(term.fa) + '" title="راهنما">?</button>' : '') +
      '</h3>' +
      (term.en !== term.fa ? faLine(term.en, 'htitle-fa') : '') +
      (hint ? '<p class="hhelp" id="hhelp-' + key + '" data-help-panel="' + key +
        '" hidden>' + faLine(hint) + '</p>' : '') +
      '</div><span class="hspacer"></span>' + (action || '') + '</div>';
  }

  function greeting(): string {
    const h = new Date().getHours();
    return h < 12 ? 'صبح بخیر' : h < 18 ? 'روز بخیر' : 'عصر بخیر';
  }

  /* ---- the first thirty seconds ------------------------------------------
     A greeting band says whose page this is, and then one card says why the
     app exists: the claim, the one next step for this learner, and a picture
     of the work - a signal that is drawn once, from their level, not a stock
     promise. The card is the one deep surface on the page, painted from the
     theme's own deep ink so it belongs to the palette in both themes. */
  const CEFR = ['pre', 'a1', 'a2', 'b1', 'b2', 'c1', 'c2'];
  /* Fixed amplitudes, one gold peak at the centre: a drawn signal, so the
     heights never move and no one reads a live meter into them. */
  const WAVE = [8, 13, 10, 21, 30, 18, 41, 65, 42, 28, 55, 87, 112, 73, 44,
    109, 147, 119, 64, 90, 111, 72, 37, 56, 66, 37, 21, 35, 25, 14, 21, 11, 7];

  /* One SVG, one viewBox: the bars keep their proportions at any width, and
     the gold peak is a class rather than a hand-positioned div. */
  function signalSvg(): string {
    const w = 6, gap = 9;
    const bars = WAVE.map((h, k) => {
      const x = 3 + k * gap;
      return '<rect x="' + x + '" y="' + (90 - h / 2) + '" width="' + w +
        '" height="' + h + '" rx="3"' +
        (k === 16 ? ' class="peak"' : '') + '/>';
    }).join('');
    return '<svg class="hsig-wave" viewBox="0 0 300 180" preserveAspectRatio="xMidYMid meet" ' +
      'aria-hidden="true" focusable="false">' + bars + '</svg>';
  }

  function hero(s: HomeData): string {
    const lv = s.level;
    const band = bandName(lv.overall) || '';
    const now = lv.overall ? String(lv.overall).toLowerCase() : '';
    const at = CEFR.indexOf(now);
    const next = at >= 0 && at < CEFR.length - 1
      ? (CEFR[at + 1] || '').toUpperCase() : '';
    const goal = goalLabel(s.goal.minutes);
    /* Three states, and each one asks for the next real thing:
       no result -> take the level check; a result -> carry on with the
       recommendation the engine already made. */
    const assessed = !!lv.result;
    const cta = assessed ? (s.rec.cta || 'ادامهٔ یادگیری') : 'سطحم را پیدا کن';
    /* "check" opens the level panel and starts the test in one tap. */
    const action = assessed ? 'data-home="rec"' : 'data-home="check"';
    const meta = assessed
      ? ((s.rec.meta || []).filter(Boolean)[0] || goal)
      : 'سنجش کوتاه · حدود ۵ دقیقه';
    const lesson = s.rec.title || '';
    const skillFa = assessed
      ? (HomeTerms.faFor('skill.' + s.rec.skill, 'full') || s.rec.skill) : '';
    return '<header class="hgreet">' +
        '<div class="hgreet-t">' +
        '<p class="hkick">فضای یادگیری شخصی شما</p>' +
        /* No comma and no full stop here: the greeting and the name are two
           phrases, and the punctuation read as a broken line in Persian. */
        '<h2 id="hgreet">' + greeting() + ' ' + esc(accountName()) + '</h2>' +
        '</div>' +
        '<div class="hgoalchip"><i aria-hidden="true"></i><div>' +
        '<small>هدف کنونی</small><b>' + esc(goal) + ' در روز</b></div>' +
        '<button type="button" class="hgoaledit" data-home="goal" ' +
        'aria-label="تغییر هدف روزانه" title="تغییر هدف">✎</button></div></header>' +

      '<section class="hsig" aria-labelledby="hsig-title">' +
        '<div class="hsig-copy">' +
        '<h2 class="hsig-title" id="hsig-title">' +
        '<span class="hsig-l1" dir="ltr" lang="en">Your English.<br>Your Potential.</span>' +
        '<span class="hsig-l2" dir="ltr" lang="en">Your Next Level.</span></h2>' +
        '<p class="hsig-sub" dir="rtl" lang="fa">' +
        (band ? 'سطح تو ' + esc(band) + ' است و هدف این هفته ' + esc(goal) + ' در روز. '
          : 'هنوز سطحت سنجیده نشده؛ یک سنجش کوتاه کافی است تا مسیر مال خودت شود. ') +
        'یک تمرین کوتاه، دقیقاً از همان جایی که ماندی.</p>' +
        '<div class="hsig-actions">' +
        '<button type="button" class="hsig-cta" ' + action + '>' +
        '<span>' + esc(cta) + '</span>' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M4 12h15M13 6l6 6-6 6"/></svg></button>' +
        '<span class="hsig-meta">' + esc(meta) + '</span></div></div>' +

        '<div class="hsig-art">' +
        '<span class="hsig-orbit o1"></span><span class="hsig-orbit o2"></span>' +
        '<span class="hsig-orbit o3"></span>' +
        signalSvg() +
        (assessed
          ? '<p class="hsig-tag" dir="ltr" lang="en"><i></i>NEXT UP</p>' +
            '<span class="hsig-fig" dir="rtl" lang="fa">درس بعدی تو</span>' +
            '<div class="hsig-lesson">' +
            '<b class="hsig-lesson-t" dir="auto">' + esc(lesson) + '</b>' +
            '<span class="hsig-lesson-fa" dir="rtl" lang="fa">' + esc(skillFa) + '</span></div>'
          : '<p class="hsig-tag" dir="ltr" lang="en"><i></i>YOUR NEXT LEVEL</p>' +
            '<span class="hsig-fig" dir="rtl" lang="fa">مسیر تو</span>') +
        (band
          ? '<div class="hsig-path"><b>' + esc(band) + '</b>' +
            '<span>سطح کنونی</span>' + (next ? '<i class="hsig-bar"></i>' : '') +
            (next ? '<span>هدف بعدی</span><b class="next">' + next + '</b>' : '') + '</div>'
          : '') +
        '</div></section>';
  }

  function weekCard(s: HomeData): string {
    /* The page speaks Persian, so the week speaks Persian too: the browser
       gives English letters ("S S F ...") for a Persian calendar row. */
    const FA_DAY = ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'];
    const days = s.week.week.map((d, i) => {
      const k = s.week.keys[i] ?? '';
      const on = s.week.active && s.activity.has(k);
      return '<div class="hday' + (on ? ' on' : '') +
        (k === todayKey() ? ' today' : '') + '"><i aria-hidden="true"></i><span>' +
        FA_DAY[d.getDay()] + '</span></div>';
    }).join('');
    let quiz;
    if (!s.weekly || !s.weekly.enough) {
      /* No note here: a count of learned items that repeats what the week
         card already shows is redundant, so the not-enough state is silent. */
      quiz = '';
    } else if (s.weekly.status === 'completed') {
      quiz = '<p class="hnote">مرور این هفته کامل است' +
        (s.weekly.result ? ': ' + s.weekly.result.right + ' پاسخ درست از ' + s.weekly.result.total : '') +
        '. <button type="button" class="hlink" data-home="weekly" data-view="result">دیدن نتیجه ←</button></p>' +
        (faFor('note.weeklyDone') && s.weekly.result
          ? '<p class="hnote hnote-fa">' + faLine(HomeTerms.get('note.weeklyDone').fa
              .replace('{r}', String(s.weekly.result.right)).replace('{t}', String(s.weekly.result.total))) + '</p>' : '');
    } else if (s.weekly.open) {
      quiz = '<p class="hnote">مرور این هفته باز است. <button type="button" class="hlink" data-home="weekly" data-view="quiz">' +
        (s.weekly.status === 'started' ? 'ادامه ←' : 'شروع ←') + '</button></p>' +
        (faFor('note.weeklyOpen')
          ? '<p class="hnote hnote-fa">' + faLine(HomeTerms.get('note.weeklyOpen').fa) + '</p>' : '');
    } else {
      quiz = '<p class="hnote">مرور هفتگی جمعه ساعت ۹ صبح (تهران) باز می‌شود.</p>' +
        (faFor('note.weeklyFriday')
          ? '<p class="hnote hnote-fa">' + faLine(HomeTerms.get('note.weeklyFriday').fa) + '</p>' : '');
    }
    const todayMin = Math.floor(s.study.today / 60);
    const goalDone = todayMin >= s.goal.minutes;
    const goalText = goalDone
      ? todayMin + ' دقیقه امروز · هدف ' + s.goal.minutes + ' دقیقه · انجام شد ✓'
      : todayMin + ' دقیقه امروز · هدف ' + s.goal.minutes + ' دقیقه · ' +
        (s.goal.minutes - todayMin) + ' دقیقه باقی مانده است';
    const goalNote = goalDone
      ? (faFor('note.goalDone') ? '<p class="hnote hgoalnote">' + faLine(HomeTerms.get('note.goalDone').fa) + '</p>' : '')
      : (faFor('note.goalLeft') ? '<p class="hnote hgoalnote">' + faLine(HomeTerms.get('note.goalLeft').fa.replace('{n}', String(s.goal.minutes - todayMin))) + '</p>' : '');
    return '<section class="hcard hweek">' +
      head('week', ICON.week,
        '<button type="button" class="hlink" data-home="goal">تعیین هدف</button>') +
      '<div class="hweeknum"><b>' + s.week.active + '</b><span>' +
      (s.week.active === 1 ? 'روز فعال از ۷' : 'روزهای فعال از ۷') + '</span></div>' +
      '<div class="hdays" role="img" aria-label="' + s.week.active + ' روز فعال در هفت روز اخیر">' + days + '</div>' +
      '<div class="hgoalrow"><b>هدف روزانه</b><span>' + goalText + '</span></div>' + goalNote +
      '<div class="hprogressline"><div class="hbar"><i style="width:' +
      Math.min(100, Math.round((s.study.today / 60) * 100 / s.goal.minutes)) + '%"></i></div></div>' +
      '<div class="hstreak"><span class="hflame" aria-hidden="true">🔥</span><div><b>' +
      s.streak.current + ' روز پیاپی</b><small>' +
      (s.streak.best > s.streak.current
        ? 'بهترین رکورد: ' + s.streak.best + ' روز'
        : s.streak.current ? 'تا امروز ادامه دارد' : 'با یک فعالیت در برنامه شروع می‌شود') +
      '</small></div></div>' +
      (editingGoal ? goalForm(s) : '') +
      quiz + '</section>';
  }

  /* Today's goal, minutes done and streak, always visible at the top. */
  function statsStrip(s: HomeData): string {
    const todayMin = Math.floor(s.study.today / 60);
    const cells: [string, string][] = [
      ['هدف امروز', goalLabel(s.goal.minutes)],
      ['دقیقه امروز', todayMin + ' از ' + s.goal.minutes],
      ['روز پیاپی', s.streak.current + ' روز'],
    ];
    return '<div class="hstats3" role="list" aria-label="پیشرفت امروز">' +
      cells.map(([k, v]) => '<div class="hstat3" role="listitem"><span>' + esc(k) +
        '</span><b>' + esc(v) + '</b></div>').join('') + '</div>';
  }

  /* Continue where you left off, and today's due review count. */
  function quickCards(s: HomeData): string {
    let html = '<div class="hquick">';
    if (s.last) {
      const title = s.last.titleFa || s.last.title;
      html += '<section class="hcontinue">' +
        '<span class="hcontinue-k">ادامه از جایی که ماندی</span>' +
        '<b>' + esc(s.last.fa) + ' <small dir="ltr" lang="en">' + esc(s.last.en) + '</small></b>' +
        (title ? '<span class="hcontinue-lesson">' + esc(title) + '</span>' : '') +
        '<button type="button" class="hcontinue-go" data-home="panel" data-panel="' +
        esc(s.last.panel) + '">ادامه ←</button></section>';
    }
    html += '<section class="hdue">' +
      '<span class="hcontinue-k">مرور امروز</span>' +
      '<b>' + s.due + (s.due === 1 ? ' مورد برای مرور' : ' مورد برای مرور') + '</b>' +
      '<button type="button" class="hcontinue-go" data-home="panel" data-panel="rpanel">' +
      (s.due ? 'شروع مرور ←' : 'دیدن مرور ←') + '</button></section>';
    return html + '</div>';
  }

  function goalForm(s: HomeData): string {
    return '<div class="hgoalform">' +
      '<span class="hgoalform-t">زمان روزانه در برنامه' +
      faLine('زمان روزانه', 'hlabel-fa') + '</span>' +
      '<div class="hgoalopts" role="group" aria-label="هدف روزانه">' +
      GOAL_MINUTES.map((m) =>
        '<button type="button" class="hgoalopt' + (m === s.goal.minutes ? ' on' : '') +
        '" data-home="goalset" data-min="' + m + '" aria-pressed="' + (m === s.goal.minutes) + '">' +
        goalLabel(m) + '</button>').join('') +
      '</div></div>';
  }

  function skillsCard(s: HomeData): string {
    if (!s.level.result) return '';
    const rows = s.skills.map((r) => {
      const cls = r.state === 'assessed' ? '' : r.state === 'practice' ? ' weak' : ' none';
      const bar = r.share == null ? 0 : clamp(r.share, 0, 100);
      const label = r.state === 'assessed' ? bandName(r.band) :
        r.state === 'practice' ? 'تمرین' : '—';
      return '<button type="button" class="hskill" data-home="panel" data-panel="' +
        esc(r.panel) + '" style="border:0;background:transparent;text-align:start;cursor:pointer;color:inherit;font:inherit;width:100%">' +
        '<span class="hsrow"><b lang="fa" dir="rtl">' + esc(r.label) + '</b>' +
        (r.improved ? '<span class="hgain" title="سطح بالاتر از سنجش قبلی">↑</span>' : '') +
        '<span class="hband' + cls + '">' + esc(label) + '</span></span>' +
        (r.share == null ? '' : '<span class="hsbar' + (r.state === 'practice' ? ' practice' : '') +
          '"><i style="width:' + bar + '%"></i></span>') +
        '<small>' + (r.noteFa ? '<span dir="rtl" lang="fa">' + esc(r.noteFa) + '</span>' : '') + '</small></button>';
    }).join('');
    return '<section class="hcard hskills-card">' +
      head('skills', ICON.skills,
        '<button type="button" class="hlink" data-home="check">گزارش ←</button>') +
      '<div class="hskills">' + rows + '</div>' +
      '</section>';
  }

  function recCard(s: HomeData): string {
    const r = s.rec;
    return '<section class="hcard hrec">' +
      '<span class="hrskill">' + ICON.spark + ' ' +
      esc(HomeTerms.faFor('skill.' + r.skill, 'full') || r.skill) + '</span>' +
      '<h4>' + esc(r.title) + '</h4>' +
      ((r.whyFa || HomeTerms.whyFa(r.skill))
        ? '<p class="hwhy-fa">' + faLine(r.whyFa || HomeTerms.whyFa(r.skill)) + '</p>' : '') +
      '<div class="hmeta">' + (r.meta || []).filter(Boolean).map((m) => '<span>' + esc(m) + '</span>').join('') + '</div>' +
      '<button type="button" class="hbtn primary" data-home="rec">' + esc(r.cta) + '</button>' +
      '</section>';
  }

  function bandOf(s: HomeData): string {
    const r = s.level && s.level.result;
    return r ? String((r as {overall?: string}).overall || '') : '';
  }

  /* The repeated-mistake sheet: it is about the day's practice, not about the
     account, so it sits with the week and the goal rather than in settings. */
  function slipCard(): string {
    return '<section class="hcard hslip">' +
      '<div class="hhead"><span class="hicon" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
      'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M5.6 20.4V3.6"/><path d="M5.6 4.6h11l-2.4 4 2.4 4h-11"/></svg></span>' +
      '<div class="hhead-txt"><h3 lang="fa">اشتباه‌های تکرارشده</h3></div></div>' +
      '<div id="hslip">' + ports.slip().html() + '</div></section>';
  }

  /* ---- هوش یادگیری: the same card family as every other Home block ----
     The panel is read by a learner, not by the API: labels, reasons and
     numbers are Persian, long trends are de-duplicated per metric, and
     memory/preferences are a compact status line instead of raw records. */
  const faInt = (v: unknown): string => {
    const n = Number(v);
    return Number.isFinite(n) ? n.toLocaleString('fa-IR') : '—';
  };
  const faClock = (v: unknown): string => {
    const raw = String(v == null ? '' : v);
    return raw.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d] || d);
  };
  const P4_SKILL_FA: Record<string, string> = {
    grammar: 'گرامر', vocabulary: 'واژگان', vocab: 'واژگان', reading: 'خواندن',
    listening: 'شنیداری', speaking: 'گفتاری', writing: 'نوشتن', pronunciation: 'تلفظ',
    vocabulary_recognition: 'تشخیص واژه', vocabulary_usage: 'کاربرد واژه',
    study_routine: 'روتین مطالعه', study_plan: 'برنامهٔ مطالعه',
  };
  const P4_TOPIC_FA: Record<string, string> = {
    'contextual usage': 'کاربرد در جمله',
    'review retention': 'مرور واژه‌ها',
    'consistent study days': 'پیوستگی مطالعه',
    'workload completion': 'انجام برنامه',
  };
  const P4_CONF: Record<string, [string, string]> = {
    high: ['شاهد قوی', 'high'], medium: ['شاهد متوسط', 'med'], low: ['شاهد کم', 'low'],
  };
  const P4_EVENT_FA: Record<string, string> = {
    inactivity: 'مدت زیادی مطالعه نکردی', weakness: 'ضعف تازه‌ای پیدا شد',
    vocabulary_review: 'واژه‌های ذخیره‌شده آمادهٔ مرورند', plan_inconsistency: 'برنامهٔ مطالعه سنگین است',
    milestone: 'به یک نقطهٔ عطف رسیدی', decline: 'زمان مطالعه‌ات کم شده است',
  };
  const P4_EVENT_HINT: Record<string, string> = {
    'Resume your routine with a short session.': 'با یک جلسهٔ کوتاه دوباره شروع کن.',
    'Review your saved vocabulary.': 'واژه‌های ذخیره‌شده‌ات را مرور کن.',
    'Your study plan may be too heavy for your current schedule.': 'برنامهٔ مطالعه برای زمان فعلی‌ات سنگین است.',
    'Great progress! Consider the next level.': 'پیشرفت خوبی داشتی؛ سطح بعدی را امتحان کن.',
    'Your study time declined recently. A smaller schedule may help.': 'زمان مطالعه‌ات کم شده؛ برنامهٔ سبک‌تر کمک می‌کند.',
  };
  function p4SkillFa(raw: unknown): string {
    const text = String(raw == null ? '' : raw).trim();
    const key = text.toLowerCase();
    if (P4_SKILL_FA[key]) return P4_SKILL_FA[key];
    const first = key.split(/[:\s]+/)[0] || '';
    return P4_SKILL_FA[first] || text || 'مهارت';
  }
  function p4TopicFa(raw: unknown): string {
    const text = String(raw == null ? '' : raw).trim();
    return P4_TOPIC_FA[text.toLowerCase()] || text;
  }
  function p4WeaknessTitle(w: any): string {
    const skillRaw = String((w && w.skill) || '');
    const base = p4SkillFa((w && w.area) || skillRaw.split(':')[0]);
    const decline = /declining performance/i.test(skillRaw);
    let suffix = '';
    if (w && w.topic) suffix = p4TopicFa(w.topic);
    else if (/below overall level/i.test(skillRaw)) suffix = 'پایین‌تر از سطح کلی';
    else if (/consistent study days/i.test(skillRaw)) suffix = 'پیوستگی مطالعه';
    else if (/workload completion/i.test(skillRaw)) suffix = 'میزان انجام';
    else if (/review retention/i.test(skillRaw)) suffix = 'مرور واژه‌ها';
    else if (/contextual usage/i.test(skillRaw)) suffix = 'کاربرد در جمله';
    return (decline ? 'افت عملکرد · ' : '') + base + (suffix ? ' · ' + suffix : '');
  }
  function p4ReasonFa(w: any): string {
    const reason = String((w && w.reason) || '');
    if (!reason) return '';
    let m = reason.match(/^(.+) band (\w+) is below overall level (\w+)\.$/i);
    if (m) return p4SkillFa(m[1]) + ' در سطح ' + faClock(m[2]) + ' است، پایین‌تر از سطح کلی ' + faClock(m[3]) + '.';
    m = reason.match(/^Only (\d+) active study day\(s\) in (\d+) tracked day\(s\)\.$/i);
    if (m) return 'فقط ' + faInt(m[1]) + ' روز مطالعهٔ فعال در ' + faInt(m[2]) + ' روز ثبت‌شده داری.';
    m = reason.match(/^Tracked (\d+) of (\d+) planned weekly minutes \((\d+)%\)\.$/i);
    if (m) return faInt(m[1]) + ' دقیقه از ' + faInt(m[2]) + ' دقیقهٔ برنامهٔ هفتگی ثبت شده است (' + faInt(m[3]) + '٪).';
    m = reason.match(/^(\d+) saved review item\(s\) are due for revision\.$/i);
    if (m) return faInt(m[1]) + ' مورد ذخیره‌شده برای مرور آماده است.';
    m = reason.match(/^(\d+) saved review item\(s\) available\.$/i);
    if (m) return faInt(m[1]) + ' مورد ذخیره‌شده برای مرور داری.';
    m = reason.match(/^Vocabulary recognition accuracy is (\d+)% but contextual usage accuracy is (\d+)%\.$/i);
    if (m) return 'دقت تشخیص واژه ' + faInt(m[1]) + '٪ است، اما دقت کاربرد آن در جمله ' + faInt(m[2]) + '٪ است.';
    m = reason.match(/^(\d+) of (\d+) recent (.+?) answers were incorrect(?: \((.+)\))?\.$/i);
    if (m) {
      const topic = p4TopicFa(m[4] || '');
      const label = topic || p4SkillFa(m[3]);
      return faInt(m[1]) + ' از ' + faInt(m[2]) + ' پاسخ اخیر در «' + label + '» نادرست بود.';
    }
    m = reason.match(/^Accuracy for (.+) fell from (\d+)% to (\d+)%\.$/i);
    if (m) return 'دقت «' + p4TopicFa(m[1]) + '» از ' + faInt(m[2]) + '٪ به ' + faInt(m[3]) + '٪ پایین آمده است.';
    if (/^No active study day recorded in the last 7 days\.$/i.test(reason)) return 'در ۷ روز گذشته روز مطالعهٔ فعالی ثبت نشده است.';
    if (/^No study time recorded this week\.$/i.test(reason)) return 'این هفته زمان مطالعه‌ای ثبت نشده است.';
    if (/^Tracked study time is far below the planned workload\.$/i.test(reason)) return 'زمان مطالعهٔ ثبت‌شده بسیار کمتر از برنامه است.';
    if (/^Persistent weaknesses need more practice time\.$/i.test(reason)) return 'ضعف‌های پایدار به تمرین بیشتری نیاز دارند.';
    if (/^No persistent weaknesses detected/i.test(reason)) return 'ضعف پایداری دیده نشد؛ می‌توانی چالش بیشتری امتحان کنی.';
    return reason;
  }
  function p4RecTitle(r: any): string {
    const type = String((r && r.type) || '');
    if (type === 'practice_skill') return 'تمرین ' + p4SkillFa(r && (r.skill || r.area));
    const map: Record<string, string> = {
      adjust_schedule: 'برنامهٔ مطالعه را واقع‌بینانه‌تر کن',
      reduce_workload: 'حجم مطالعهٔ روزانه را کم کن',
      review_vocabulary: 'واژه‌های ذخیره‌شده را مرور کن',
      resume_study: 'مطالعه را دوباره شروع کن',
    };
    return map[type] || String((r && r.title) || 'پیشنهاد');
  }
  function phase4Head(loading?: boolean): string {
    return '<div class="hhead"><span class="hicon" aria-hidden="true">' + ICON.spark + '</span>' +
      '<div class="hhead-txt"><h3 lang="fa">هوش یادگیری</h3>' +
      '<p>تحلیل پاسخ‌ها، روند و پیشنهاد برنامهٔ مطالعه</p></div>' +
      '<span class="hspacer"></span>' +
      '<button type="button" class="hbtn ghost hp4-refresh" data-phase4="analyze"' +
      (loading ? ' disabled' : '') + '>' + (loading ? 'در حال تحلیل…' : 'تحلیل دوباره') + '</button></div>';
  }
  function phase4Placeholder(): string {
    return '<section class="hcard hphase4" id="hphase4">' + phase4Head(true) +
      '<div class="hp4-body"><div class="hskel"></div></div></section>';
  }

  function phase4Card(d: any): string {
    const s = d && d.summary ? d.summary : {};
    const weaknesses = (Array.isArray(d && d.weaknesses) ? d.weaknesses : (Array.isArray(s.weaknesses) ? s.weaknesses : []))
      .filter((w: any) => w && w.status !== 'resolved');
    const trends = Array.isArray(d && d.trends) ? d.trends : (Array.isArray(s.trends) ? s.trends : []);
    const recs = Array.isArray(d && d.recommendations) ? d.recommendations : (Array.isArray(s.recommendations) ? s.recommendations : []);
    const events = Array.isArray(d && d.events) ? d.events : [];
    const opt = d && d.optimization ? d.optimization : (s.optimization || null);
    const prefs = d && d.prefs ? d.prefs : {};
    const memory = Array.isArray(d && d.memory) ? d.memory : [];

    let html = phase4Head() + '<div class="hp4-body">';
    html += '<div class="hp4-stats">' +
      '<div class="hp4-stat"><span>سطح فعلی</span><b>' + esc(s.level || '—') + '</b></div>' +
      '<div class="hp4-stat"><span>روزهای فعال</span><b>' + faInt(s.active_days || 0) + '</b></div>' +
      '<div class="hp4-stat"><span>دقیقهٔ هفتگی</span><b>' + (s.weekly_minutes != null ? faInt(s.weekly_minutes) : '—') + '</b></div>' +
      '</div>';

    const weaknessItems = weaknesses.slice(0, 6).map((w: any) => {
      const conf = P4_CONF[String(w.confidence || '').toLowerCase()] || ['', ''];
      const reason = p4ReasonFa(w);
      return '<li class="hp4-item"><div class="hp4-itop"><b>' + esc(p4WeaknessTitle(w)) + '</b>' +
        (conf[0] ? '<span class="hp4-tag ' + conf[1] + '">' + conf[0] + '</span>' : '') +
        '</div>' + (reason ? '<p>' + esc(reason) + '</p>' : '') + '</li>';
    }).join('');

    const seenRec: Record<string, boolean> = {};
    const uniqueRecs = recs.filter((r: any) => r && r.status !== 'rejected')
      .filter((r: any) => {
        const key = String(r.type || '') + '|' + p4RecTitle(r);
        if (seenRec[key]) return false;
        seenRec[key] = true;
        return true;
      }).slice(0, 4);
    const recItems = uniqueRecs.map((r: any) => {
      const reason = p4ReasonFa(r);
      return '<li class="hp4-item"><div class="hp4-itop"><b>' + esc(p4RecTitle(r)) + '</b></div>' +
        (reason ? '<p>' + esc(reason) + '</p>' : '') + '</li>';
    }).join('');

    html += '<div class="hp4-grid">';
    html += '<section class="hp4-section"><div class="hp4-sh"><b>نقاط ضعف</b>' +
      (weaknesses.length ? '<small>' + faInt(weaknesses.length) + ' مورد</small>' : '') + '</div>' +
      (weaknessItems ? '<ul class="hp4-list">' + weaknessItems + '</ul>' : '<p class="hp4-empty">دادهٔ کافی برای تشخیص ضعف نیست.</p>') +
      '</section>';
    html += '<section class="hp4-section"><div class="hp4-sh"><b>پیشنهادها</b>' +
      (recItems ? '<small>' + faInt(uniqueRecs.length) + ' مورد</small>' : '') + '</div>' +
      (recItems ? '<ul class="hp4-list">' + recItems + '</ul>' : '<p class="hp4-empty">پیشنهاد تازه‌ای نیست.</p>') +
      '</section>';
    html += '</div>';

    if (opt && Array.isArray(opt.changes) && opt.changes.length) {
      const changeItems = opt.changes.map((c: any) => {
        const field = String((c && c.field) || '');
        let title = field.replace(/_/g, ' ');
        if (field === 'daily_minutes') title = 'زمان مطالعهٔ روزانه: از ' + faInt(c.from) + ' به ' + faInt(c.to) + ' دقیقه';
        else if (field === 'focus') title = 'تمرکز بیشتر روی ' + (Array.isArray(c.to) ? c.to.map(p4SkillFa).join('، ') : p4SkillFa(c.to));
        else if (field === 'difficulty') title = c.to === 'decrease' ? 'کاهش سطح دشواری' : 'افزایش سطح دشواری';
        const reason = p4ReasonFa(c);
        return '<li class="hp4-item"><div class="hp4-itop"><b>' + esc(title) + '</b></div>' +
          (reason ? '<p>' + esc(reason) + '</p>' : '') + '</li>';
      }).join('');
      html += '<section class="hp4-opt"><div class="hp4-sh"><b>پیشنهاد تغییر برنامه</b>' +
        (opt.status === 'applied' ? '<span class="hp4-tag up">اعمال شد</span>' : '') + '</div>' +
        '<ul class="hp4-list">' + changeItems + '</ul>';
      if (opt.id && opt.status !== 'applied' && opt.status !== 'rejected') {
        html += '<div class="hp4-actions">' +
          '<button type="button" class="hbtn primary" data-phase4="apply-plan" data-version="' + esc(opt.id) + '">اعمال</button>' +
          '<button type="button" class="hbtn ghost" data-phase4="reject-plan" data-version="' + esc(opt.id) + '">رد</button>' +
          '</div>';
      }
      html += '</section>';
    }

    const seenTrend: Record<string, boolean> = {};
    const trendRows = trends.filter((t: any) => {
      const key = String((t && t.metric) || '') + '|' + String((t && t.period) || '');
      if (seenTrend[key]) return false;
      seenTrend[key] = true;
      return true;
    }).slice(0, 4).map((t: any) => {
      const metric = String((t && t.metric) || '');
      let label = metric.replace(/_/g, ' ');
      let value = faInt(t && t.value);
      if (metric === 'study_minutes') { label = 'زمان مطالعه'; value = faInt(t.value) + ' دقیقه'; }
      else if (metric === 'topic_accuracy') { label = 'دقت «' + p4TopicFa(t.period) + '»'; value = faInt(t.value) + '٪'; }
      else if (metric === 'cefr_level') { label = 'سطح کلی'; value = ['Pre-A1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'][Number(t.value)] || faInt(t.value); }
      const dir = String((t && t.direction) || 'flat');
      const dirMap: Record<string, [string, string, string]> = {
        up: ['↑', 'بیشتر', 'up'], down: ['↓', 'کمتر', 'down'], flat: ['→', 'بی‌تغییر', 'flat'],
      };
      const dm: [string, string, string] = dirMap[dir] || dirMap.flat || ['→', 'بی‌تغییر', 'flat'];
      return '<li class="hp4-trend"><span class="hp4-trend-k">' + esc(label) + '</span>' +
        '<span class="hp4-trend-v">' + esc(value) + '</span>' +
        '<span class="hp4-tag ' + dm[2] + '">' + dm[0] + ' ' + dm[1] + '</span></li>';
    }).join('');
    if (trendRows) {
      html += '<section class="hp4-section"><div class="hp4-sh"><b>روند</b></div>' +
        '<ul class="hp4-trends">' + trendRows + '</ul></section>';
    }

    if (events.length) {
      const eventRows = events.slice(0, 3).map((e: any) => {
        const type = String((e && e.event_type) || '');
        const payload = (e && e.payload) || {};
        let hint = P4_EVENT_HINT[String(payload.suggestion || '')] || '';
        if (!hint) {
          const m = String(payload.suggestion || '').match(/^Add focused practice for (.+)\.$/i);
          if (m) hint = 'تمرین متمرکز روی ' + p4SkillFa(m[1]) + ' را اضافه کن.';
        }
        if (!hint && payload.reason) hint = p4ReasonFa({reason: payload.reason});
        return '<li class="hp4-item"><div class="hp4-itop"><b>' + esc(P4_EVENT_FA[type] || 'یادآوری') + '</b></div>' +
          (hint ? '<p>' + esc(hint) + '</p>' : '') + '</li>';
      }).join('');
      html += '<section class="hp4-section"><div class="hp4-sh"><b>یادآوری‌ها</b></div>' +
        '<ul class="hp4-list">' + eventRows + '</ul></section>';
    }

    const tz = String(prefs.timezone || 'UTC');
    const quietStart = faClock(prefs.quiet_hours_start || '');
    const quietEnd = faClock(prefs.quiet_hours_end || '');
    const quiet = quietStart && quietEnd ? quietStart + ' تا ' + quietEnd : '';
    const notify = (prefs.enabled === false ? 'خاموش' : 'روشن') + (quiet ? ' · سکوت ' + quiet : '');
    const memText = memory.length ? faInt(memory.length) + ' یادداشت ثبت شده' : 'رکوردی نیست';
    html += '<div class="hp4-meta">' +
      '<div class="hp4-meta-item"><span>حافظهٔ یادگیرنده</span><b>' + memText + '</b></div>' +
      '<div class="hp4-meta-item"><span>اعلان‌ها</span><b>' + esc(notify) + '</b>' +
      '<small>منطقهٔ زمانی: <bdi dir="ltr">' + esc(tz) + '</bdi></small></div>' +
      '</div>';
    html += '</div>';
    return html;
  }

  async function loadPhase4(): Promise<void> {
    if (phase4Loading) return;
    phase4Loading = true;
    const cloud = (window as any).Cloud;
    const token = cloud && cloud.accessToken ? cloud.accessToken : null;
    const headers: Record<string, string> = token ? { Authorization: 'Bearer ' + token } : {};
    const base = '/api/v1';
    const get = async (path: string) => {
      const res = await fetch(base + path, { headers });
      if (!res.ok) throw new Error('request_failed');
      const json = await res.json();
      return json && json.data ? json.data : json;
    };
    try {
      const [summaryData, weaknessesData, trendsData, recsData, optData, eventsData, prefsData, memoryData] = await Promise.all([
        get('/intelligence/summary'),
        get('/intelligence/weaknesses'),
        get('/intelligence/trends'),
        get('/intelligence/recommendations'),
        get('/intelligence/study-plan/optimization'),
        get('/proactive/events'),
        get('/notification-preferences'),
        get('/learner-memory'),
      ]);
      phase4Data = {
        summary: summaryData && summaryData.summary ? summaryData.summary : summaryData,
        weaknesses: weaknessesData ? weaknessesData.weaknesses : [],
        trends: trendsData ? trendsData.trends : [],
        recommendations: recsData ? recsData.recommendations : [],
        optimization: optData ? optData.optimization : null,
        events: eventsData ? eventsData.events : [],
        prefs: prefsData ? prefsData.preferences : {},
        memory: memoryData ? memoryData.items : [],
      };
      const el = document.getElementById('hphase4');
      if (el) {
        el.innerHTML = phase4Card(phase4Data);
        bindPhase4(el);
      }
    } catch (e) {
      const el = document.getElementById('hphase4');
      if (el) {
        el.innerHTML = phase4Head(false) + '<div class="hp4-body"><div class="hempty">اطلاعات هوش یادگیری در دسترس نیست.</div></div>';
        bindPhase4(el);
      }
    } finally {
      phase4Loading = false;
    }
  }

  function bindPhase4(root: HTMLElement): void {
    if (root.dataset.phase4Bound) return;
    root.dataset.phase4Bound = '1';
    root.addEventListener('click', (ev) => {
      const el = (ev.target as Element | null)?.closest('[data-phase4]') as HTMLElement | null;
      if (!el || !root.contains(el)) return;
      const what = el.dataset.phase4;
      const version = el.dataset.version;
      const token = (window as any).Cloud?.accessToken;
      const headers: Record<string, string> = token ? { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
      const reset = () => { el.removeAttribute('disabled'); el.textContent = what === 'analyze' ? 'تحلیل دوباره' : what === 'apply-plan' ? 'اعمال' : 'رد'; };
      if (what === 'apply-plan' && version) {
        const opt = phase4Data && phase4Data.optimization ? phase4Data.optimization : {};
        el.setAttribute('disabled', 'disabled'); el.textContent = 'در حال اعمال…';
        fetch('/api/v1/intelligence/study-plan/apply', { method: 'POST', headers, body: JSON.stringify({ version_id: version, plan: opt.proposed || opt }) })
          .then(() => { void loadPhase4(); }).catch(reset);
      }
      if (what === 'reject-plan' && version) {
        el.setAttribute('disabled', 'disabled'); el.textContent = 'در حال رد…';
        fetch('/api/v1/intelligence/study-plan/reject', { method: 'POST', headers, body: JSON.stringify({ version_id: version }) })
          .then(() => { void loadPhase4(); }).catch(reset);
      }
      if (what === 'analyze') {
        el.setAttribute('disabled', 'disabled'); el.textContent = 'در حال تحلیل…';
        fetch('/api/v1/intelligence/analyze', { method: 'POST', headers })
          .then(() => { void loadPhase4(); }).catch(reset);
      }
    });
  }

  function achievements(s: HomeData): string {
    const badges = badgeList(s.study, s.mastery, bandOf(s));
    const earned = badges.filter((b) => b.got >= b.goal).length;
    const grid = '<div class="hbadges">' + badges.map((b) => badgeHTML(b, minutesText)).join('') + '</div>';
    return '<section class="hcard hach">' + head('milestones', ICON.spark,
      '<span class="hcount">' + earned + ' از ' + badges.length + '</span>') +
      grid +
      '</section>';
  }

  /* ---- the study plan: a glass card over the dashboard ------------------
     The plan is built from the result the level check already saved, so it can
     say why a section is first without asking anyone. The card shows section
     names and nothing else: a list of titles is something a learner can read
     at a glance and a paragraph is not.

     It is an overlay, not a page - the dashboard stays behind it, and closing
     it writes nothing: the plan is a record, and dismissing a card is not a
     reason to throw the record away. */
  function planHost(): PlanHost {
    let host = document.getElementById('hplan') as PlanHost | null;
    if (host) return host;
    host = document.createElement('div') as PlanHost;
    host.id = 'hplan';
    host.className = 'hplan';
    host.hidden = true;
    /* The plan is advice for an Iranian learner: the card reads right to left,
       and the close control sits on the opposite edge from the text. */
    host.dir = 'rtl';
    host.lang = 'fa';
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-modal', 'true');
    host.setAttribute('aria-labelledby', 'hplan-title');
    host.setAttribute('aria-describedby', 'hplan-level');
    host.innerHTML =
      '<div class="hplan-glass" aria-hidden="true"></div>' +
      '<div class="hplan-card" dir="rtl" lang="fa">' +
      '<button type="button" class="hplan-x" data-plan="close" ' +
      'aria-label="بستن برنامهٔ مطالعه" title="بستن">' +
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" aria-hidden="true"><path d="M3.2 3.2l9.6 9.6M12.8 3.2L3.2 12.8"/></svg>' +
      '</button>' +
      '<div class="hplan-head">' +
      '<div class="hplan-top">' +
      '<p class="hplan-kick"><i aria-hidden="true"></i> ' +
      esc(HomeTerms.get('plan.from').fa) + '</p>' +
      '<span class="hplan-count" id="hplan-count"></span>' +
      '</div>' +
      '<h2 id="hplan-title" lang="fa">' + esc(HomeTerms.get('plan.title').fa) + '</h2>' +
      '<p class="hplan-fa" id="hplan-fa" dir="ltr" lang="en"></p>' +
      '<div class="hplan-lv" id="hplan-level"></div>' +
      '<div class="hplan-stats" id="hplan-stats"></div>' +
      '</div>' +
      '<div class="hplan-listwrap">' +
      '<div class="hplan-listhead"><span class="hplan-listhead-t">ترتیب یادگیری</span>' +
      '<span class="hplan-listhead-h">دستهٔ کنار هر بخش را بزن و جابه‌جا کن</span></div>' +
      '<ol class="hplan-list" id="hplan-list"></ol>' +
      '</div>' +
      '<p class="hplan-pick" id="hplan-pick" hidden>' +
      '<span class="hplan-pick-txt"></span>' +
      '<span class="hplan-pick-btns">' +
      '<button type="button" class="hbtn ghost" data-plan="pick-up" ' +
      'id="hplan-up" aria-label="بردن به بالاتر">↑</button>' +
      '<button type="button" class="hbtn ghost" data-plan="pick-down" ' +
      'id="hplan-down" aria-label="بردن به پایین‌تر">↓</button>' +
      '<button type="button" class="hbtn ghost" data-plan="pick-off" ' +
      'id="hplan-pick-off">لغو</button>' +
      '</span></p>' +
      '<p class="hplan-hint" id="hplan-hint" hidden>' +
      '<span class="hplan-hint-txt"></span>' +
      '<button type="button" class="hbtn ghost" data-plan="manual-off" ' +
      'id="hplan-off">ترتیب بر اساس مدرک</button>' +
      '</p>' +
      '<div class="hplan-foot">' +
      '<span class="hplan-footnote" id="hplan-footnote"></span>' +
      '<button type="button" class="hbtn primary" data-plan="go" id="hplan-go">شروع</button>' +
      '</div></div>';
    document.body.appendChild(host);
    host.addEventListener('click', onPlanClick);
    /* Escape puts a held section down wherever it is, without leaving it in a
       state nobody asked for. */
    host.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !pickedId) return;
      e.preventDefault();
      endPick(host, host._plan);
    });
    /* A modal card owns the keyboard while it is up: Tab cycles the close
       button, the sections and the action instead of walking out behind the
       glass into the dashboard. */
    host.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const items = [...host.querySelectorAll('button:not([disabled])')]
        .filter((b) => (b as HTMLElement).offsetParent !== null);
      if (!items.length) return;
      const first = items[0] as HTMLElement | undefined;
      const last = items[items.length - 1] as HTMLElement | undefined;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    });
    return host;
  }

  /* The account id is the plan's owner. A device that has never signed in
     still has an account record - the plan belongs to that, not to a name
     someone may retype. */
  function accountId(): string {
    const a = read<{id?: string; user?: string; email?: string} | null>(ACCOUNT_KEY, null) || {};
    return String(a.id || a.user || a.email || '');
  }

  /* A band the learner chose for themselves, in whichever shape it was stored:
     the page writes JSON through `write`, but a declaration typed in by an
     onboarding step could be a bare "B1" - both mean the same thing, and a
     storage format is not a reason to call a learner a beginner. */
  function declaredBand(): string | null {
    let raw: string | null = null;
    try { raw = localStorage.getItem('fluentify.level.v2.declared'); } catch { return null; }
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'string') return parsed;
      if (parsed && typeof parsed === 'object' && typeof parsed.level === 'string') {
        return parsed.level;
      }
      return null;
    } catch {
      return raw.trim();
    }
  }

  /* Everything the fallback classifier is allowed to know, and nothing more.
     An unfinished paper, a level the learner declared, and the records they
     already made - never a guess about what any of it means. */
  function planContext(s?: HomeData | null): import('./studyPlan').PlanContext {
    const level = (s && s.level) || levelState();
    const attempt = read<{finishedAt?: string; startedAt?: string; answers?: Record<string, unknown>} | null>('fluentify.level.v2.attempt', null);
    let incomplete = false;
    if (attempt && typeof attempt === 'object' && !attempt.finishedAt) {
      const answers = attempt.answers || {};
      incomplete = !!attempt.startedAt || Object.keys(answers).length > 0;
    }
    const path = (s && s.path) || (lastData && lastData.path) || null;
    const lastCheck = level.history[0] ?? null;
    return {
      result: level.overall ? level.result : null,
      unavailable: !!level.unusable,
      incomplete,
      declared: declaredBand(),
      history: {
        lessons: ((path && path.lessons) || []).length,
        /* `resume` is the next unpassed lesson, which every install has - it is
           not evidence of a learner. Only a course record makes it one. */
        resume: !!(path && path.resume && ((path.lessons || []).length > 0)),
        skills: ((lastCheck && lastCheck.skills) || {}) as unknown as Record<string, string | null | undefined>,
      },
    };
  }

  const CHEV = '<svg class="hplan-chev" viewBox="0 0 16 16" fill="none" ' +
    'stroke="currentColor" stroke-width="1.9" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true"><path d="M6 3.2 10.8 8 6 12.8"/></svg>';

  /* ---- the learner's own order on the plan ------------------------------
     Reordering is two taps: pick a section up by tapping its handle, then tap
     the row it should occupy and it lands in that row's place. The order that
     results is written onto the same plan record, so there is no second store
     to drift out of step with it. */

  /* The order the card shows for a plan. A learner's own order wins once they
     have put one; otherwise the engine's order is the one that stands. */
  const shownOrder = (plan: StudyPlanRecord | null | undefined): string[] => {
    if (!plan || !plan.sections) return [];
    if (manualOrder && manualOrder.fingerprint === plan.fingerprint &&
        manualOrder.ids && manualOrder.ids.length === plan.sections.length) {
      return manualOrder.ids.slice();
    }
    return plan.sections.map((s) => s.id);
  };

  /* One place that finds a part of the card, so the helpers below do not each
     re-implement it. */
  const inCard = (sel: string): HTMLElement | null => {
    const host = document.getElementById('hplan') as PlanHost | null;
    return (host && host.querySelector) ? host.querySelector<HTMLElement>(sel) : null;
  };

  const titleOf = (plan: StudyPlanRecord | null | undefined, id: string): string => {
    const sec = plan && plan.sections ? plan.sections.find((s) => s.id === id) : null;
    return sec ? sec.title : id;
  };

  /* The bar while a section is in the learner's hand: which one it is, what to
     do with it, and the two controls that move it a step without a finger. */
  const setPickBar = (plan: StudyPlanRecord | null | undefined): void => {
    const bar = inCard('#hplan-pick');
    if (!bar) return;
    const holding = !!(pickedId && plan && plan.sections);
    bar.hidden = !holding;
    if (!holding) return;
    const txt = bar.querySelector('.hplan-pick-txt');
    if (txt) {
      txt.textContent = 'در دست: ' + titleOf(plan, pickedId ?? '') +
        '. روی ردیفی که می‌خواهید قرار بگیرد بزنید.';
    }
  };

  /* The line under the list: shown only while an order the learner chose is
     what the card is showing, and carrying the way back to the evidence. */
  const setOrderHint = (plan: StudyPlanRecord | null | undefined): void => {
    const hint = inCard('#hplan-hint');
    if (!hint) return;
    const current = manualOrder;
    const manual = !!(current && plan &&
      current.fingerprint === plan.fingerprint);
    hint.hidden = !manual;
    if (!manual || !current) return;
    const txt = hint.querySelector('.hplan-hint-txt');
    if (txt) txt.textContent = 'ترتیب شما · ' + current.ids.length + ' بخش';
  };

  const resetManualOrder = (): void => {
    manualOrder = null;
    pickedId = null;
    setOrderHint(null);
    setPickBar(null);
  };

  /* One row. The handle is a real button, big enough for a thumb, and it is
     the only thing that starts a move: the row beside it still opens the
     section, so reordering never costs anyone a tap they did not mean. */
  const listRow = (plan: StudyPlanRecord, sec: {id: string; title: string}, i: number, total: number): string => {
    const picked = pickedId === sec.id;
    const first = i === 0;
    const cls = 'hplan-row' +
      (picked ? ' is-picked' : '') +
      (pickedId && !picked ? ' is-target' : '') +
      (first ? ' is-first' : '') +
      (manualOrder && manualOrder.fingerprint === plan.fingerprint ? ' is-manual' : '');
    return '<li class="' + cls + '" data-row="' + esc(sec.id) + '" data-section="' + esc(sec.id) + '">' +
      '<button type="button" class="hplan-grab" data-plan="pick" data-id="' +
      esc(sec.id) + '" aria-pressed="' + (picked ? 'true' : 'false') +
      '" aria-label="جابه‌جایی ' + esc(sec.title) + '">' +
      '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">' +
      '<path d="M5 3.2h.01M5 8h.01M5 12.8h.01M11 3.2h.01M11 8h.01M11 12.8h.01"/>' +
      '</svg></button>' +
      '<button type="button" class="hplan-item" data-plan="open" data-panel="' +
      esc(sec.id) + '"><span class="hplan-n" aria-hidden="true">' +
      (i < 9 ? '0' : '') + (i + 1) + '</span><span class="hplan-t"><b lang="fa" dir="rtl">' +
      esc(sec.title) + '</b><span class="hplan-sub">' +
      (first ? 'از اینجا شروع کن' : 'قدم ' + (i + 1) + ' از ' + total) +
      '</span></span><span class="hplan-chev-wrap" aria-hidden="true">' + CHEV + '</span></button></li>';
  };

  const renderRows = (host: HTMLElement, plan: StudyPlanRecord | null | undefined): void => {
    const list = host.querySelector('#hplan-list');
    if (!list || !plan || !plan.sections) return;
    const ids = shownOrder(plan);
    list.innerHTML = ids.map((id, i) => {
      const sec = plan.sections.find((s) => s.id === id);
      return sec ? listRow(plan, sec, i, plan.sections.length) : '';
    }).join('');
    const count = host.querySelector('#hplan-count');
    if (count) count.textContent = plan.sections.length + ' بخش';
    const stats = host.querySelector('#hplan-stats');
    if (stats) {
      const firstId = ids[0];
      const firstSec = firstId ? plan.sections.find((s) => s.id === firstId) : null;
      const band = plan.type === 'fallback' ? 'موقت' : (bandName(plan.level) || '—');
      stats.innerHTML =
        '<div class="hplan-stat"><span>سطح شما</span><b>' + esc(band) + '</b></div>' +
        '<div class="hplan-stat"><span>بخش‌ها</span><b>' + esc(plan.sections.length) + ' بخش</b></div>' +
        '<div class="hplan-stat hplan-stat-next"><span>قدم بعدی</span><b>' +
        esc(firstSec ? firstSec.title : '—') + '</b></div>';
    }
    const foot = host.querySelector('#hplan-footnote');
    if (foot) foot.textContent = plan.action === 'continue'
      ? 'ادامه از جایی که ماندی' : 'از بخش اول شروع کن';
  };

  /* What the card shows right now, in order. The DOM is the truth while rows
     are being moved, so a pick and a place both read it rather than a copy. */
  const shownIds = (host: HTMLElement): string[] => [...host.querySelectorAll('#hplan-list .hplan-row')]
    .map((row) => (row as HTMLElement).dataset.row || '');

  /* Write the order the learner arrived at. An order that is already the
     plan's own is not written: a plan nobody moved keeps the evidence order
     and its record untouched. */
  const applyOrder = (plan: StudyPlanRecord | null | undefined, ids: string[]): void => {
    if (!plan || !ids || ids.length !== plan.sections.length) return;
    if (ids.some((id) => !plan.sections.some((s) => s.id === id))) return;
    const same = ids.every((id, i) => id === plan.sections[i]?.id);
    if (!same) {
      studyPlan.setOrder(plan, ids);
      manualOrder = {fingerprint: plan.fingerprint, ids: ids.slice()};
    }
    const host = document.getElementById('hplan') as PlanHost | null;
    if (host) renderRows(host, plan);
    setOrderHint(plan);
    setPickBar(plan);
  };

  const focusGrab = (host: HTMLElement, id: string): void => {
    const grab = host.querySelector<HTMLElement>('.hplan-grab[data-id="' + id + '"]');
    if (!grab) return;
    try { grab.focus({preventScroll: true}); } catch { grab.focus(); }
  };

  const startPick = (host: HTMLElement, plan: StudyPlanRecord | null | undefined, id: string): void => {
    if (!plan || !plan.sections) return;
    pickedId = id;
    renderRows(host, plan);
    setPickBar(plan);
    /* Focus stays on the section's own handle, so the arrow keys keep working
       without the learner having to find it again. */
    focusGrab(host, id);
  };

  const endPick = (host: HTMLElement, plan: StudyPlanRecord | null | undefined): void => {
    if (!pickedId) return;
    const back = pickedId;
    pickedId = null;
    renderRows(host, plan);
    setPickBar(plan);
    focusGrab(host, back);
  };

  /* The row the learner tapped is the slot they chose: the held section takes
     that place and the row it lands on moves down one. Tapping the held row
     itself puts it back where it was. */
  const placeAt = (host: HTMLElement, plan: StudyPlanRecord | null | undefined, targetId: string): void => {
    if (!pickedId || !targetId || !plan) return;
    if (targetId === pickedId) { endPick(host, plan); return; }
    const ids = shownIds(host);
    const others = ids.filter((id) => id !== pickedId);
    const slot = others.indexOf(targetId);
    if (slot < 0) return;
    const next = others.slice(0, slot).concat([pickedId], others.slice(slot));
    pickedId = null;
    applyOrder(plan, next);
    focusGrab(host, targetId);
  };

  /* One step, for the two arrow buttons and for the arrow keys. */
  const step = (host: HTMLElement, plan: StudyPlanRecord | null | undefined, dir: number): void => {
    if (!pickedId) return;
    const ids = shownIds(host);
    const at = ids.indexOf(pickedId);
    const to = at + dir;
    if (at < 0 || to < 0 || to >= ids.length) return;
    const moved = ids.splice(at, 1)[0];
    if (moved === undefined) return;
    ids.splice(to, 0, moved);
    applyOrder(plan, ids);
    /* The row is redrawn in its new place, so focus has to go back to it: a
       keyboard user pressing the arrow twice must not lose the section. */
    focusGrab(host, pickedId);
  };

  function paintPlan(plan: StudyPlanRecord | null): void {
    const host = planHost();
    if (!host) return;
    host._plan = plan;
    const list = host.querySelector('#hplan-list') as HTMLElement | null;
    const lv = host.querySelector('#hplan-level') as HTMLElement | null;
    const go = host.querySelector('#hplan-go') as HTMLElement | null;
    const title = host.querySelector('#hplan-title') as HTMLElement | null;
    const titleFa = host.querySelector('#hplan-fa') as HTMLElement | null;
    if (!list || !lv || !go || !title) return;
    host.dataset.state = plan ? 'ready' : 'none';
    /* A section that is not in this plan any more cannot still be held. */
    if (pickedId && (!plan || !plan.sections.some((s) => s.id === pickedId))) {
      pickedId = null;
    }

    /* The plan overlay is part of Home, so it follows the same tier: the
       English title always, the Persian under it for anyone the check placed
       below C1, and nothing extra for a learner who reads the English fine. */
    const sayFa = (text: string): void => {
      if (!titleFa) return;
      titleFa.textContent = text;
    };
    const filled = (label: {en: string; fa: string}, extra?: string): string => esc(label.fa) +
      (extra || '');

    if (!plan) {
      /* Nothing to plan from at all: the honest card is the door to the check. */
      title.textContent = 'برنامهٔ شروع';
      sayFa('Starting plan');
      lv.innerHTML = '<b class="prov">' + filled(HomeTerms.get('plan.provisional')) + '</b>';
      const count = host.querySelector('#hplan-count');
      if (count) count.textContent = 'بدون برنامه';
      const stats = host.querySelector('#hplan-stats');
      if (stats) stats.innerHTML = '<div class="hplan-stat hplan-stat-wide"><span>برنامهٔ اختصاصی</span><b>با سنجش سطح ساخته می‌شود</b></div>';
      list.innerHTML = '<li class="hplan-empty">' +
        filled(HomeTerms.get('plan.empty')) + '</li>';
      go.innerHTML = filled(HomeTerms.get('plan.take'));
      const foot = host.querySelector('#hplan-footnote');
      if (foot) foot.textContent = 'حدود ۵ دقیقه';
      setOrderHint(null);
      setPickBar(null);
      return;
    }

    const fallback = plan.type === 'fallback';
    /* The Persian heading leads and the English sits under it: the plan is
       written for an Iranian learner, so the first line is her own language. */
    const english = plan.title || (fallback ? 'Your Learning Path' : 'Study Plan');
    title.textContent = fallback ? 'مسیر یادگیری شما' : HomeTerms.get('plan.title').fa;
    sayFa(english);
    if (fallback) {
      /* A provisional plan has no measured level to print, so it prints what it
         is instead of a band nobody checked. */
      lv.innerHTML = '<b class="prov">' + filled(HomeTerms.get('plan.provisional')) + '</b>';
    } else {
      const when = plan.at ? shortDate(plan.at) : '';
      lv.innerHTML = '<b>' + esc(bandName(plan.level)) + '</b><span>سطح CEFR' +
        (when && when !== 'بدون تاریخ' ? ' · سنجش ' + esc(when) : '') + '</span>' +
        faLine('سطح سنجیده‌شده', 'hplan-lvfa');
    }
    renderRows(host, plan);
    setOrderHint(plan);
    setPickBar(plan);
    /* The button restates the card in the same language as its title: the
       Persian action line, never the English name that sits beside it. */
    go.innerHTML = plan.action === 'continue'
      ? HomeTerms.get('plan.resume').fa
      : HomeTerms.get('plan.start').fa;
  }

  /* The keyboard half of the same two taps: Enter picks a row up, the arrows
     move it, Enter or Escape puts it down. Nothing here is a drag either. */
  function bindPlanList(host: HTMLElement, plan: StudyPlanRecord | null): void {
    const list = host.querySelector('#hplan-list') as HTMLElement | null;
    if (!list || list.dataset.live === '1') return;
    list.dataset.live = '1';
    list.addEventListener('keydown', (ev: KeyboardEvent) => {
      const grab = (ev.target as Element | null)?.closest('[data-plan="pick"]') as HTMLElement | null;
      if (!grab) return;
      const id = grab.dataset.id ?? '';
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        if (pickedId === id) endPick(host, plan);
        else startPick(host, plan, id);
        return;
      }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        endPick(host, plan);
        return;
      }
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        if (!pickedId) startPick(host, plan, id);
        step(host, plan, ev.key === 'ArrowDown' ? 1 : -1);
      }
    });
  }

  function markSeen(): void {
    try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode */ }
  }
  function clearSeen(): void {
    try { sessionStorage.removeItem(SEEN_KEY); } catch { /* private mode */ }
  }
  function seenThisSession(): boolean {
    try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch { return true; }
  }

  function showPlan(data?: HomeData | null): void {
  
    if (ports.isKids()) return;
    /* One gate for every caller: the card is never painted over the sign-in
       form, whether it was asked for by the page or by an event. */
    if (gateUp()) return;
    const s = data || lastData;
    const level = (s && s.level) ? s.level : levelState();
    setTier(level.overall);
    const ctx = planContext(s);
    const plan = studyPlan.ensure(ctx.result as import('./studyPlan').PlanResult | null, accountId(), ctx);
    const host = planHost();
    if (!host) return;
    /* An order the learner put on this exact plan is where the card starts,
       not the engine's. A plan the evidence has moved past it is painted
       back in the engine's order: their order only ever applied to that
       fingerprint. */
    if (manualOrder && manualOrder.fingerprint === (plan && plan.fingerprint)) {
      paintPlan(plan);
    } else {
      resetManualOrder();
      paintPlan(plan);
    }
    bindPlanList(host, plan);
    shownPlan = plan ? plan.fingerprint : null;
    /* The server can order the same evidence differently from the local
       engine. Ask it once per assessment and repaint only if it answered with
       a plan this build accepts - the card never waits on the network. */
    if (plan && plan.type === 'assessment' && true) {
      studyPlan.refine(ctx.result, accountId()).then((better) => {
        if (!better || (plan && better.fingerprint === plan.fingerprint)) return;
        paintPlan(better);
        shownPlan = better.fingerprint;
      }).catch(() => { /* offline, signed out, or no server: keep the local plan */ });
    }
    if (!host.hidden) return;
    host.hidden = false;
    try { document.body.classList.add('hplan-open'); } catch { /* no body yet */ }
    /* The class lands in the next frame, so the card animates from its closed
       transform instead of being painted already open. */
    requestAnimationFrame(() => host.classList.add('on'));
    const go = host.querySelector('#hplan-go') as HTMLElement | null;
    if (go) { try { go.focus({preventScroll: true}); } catch { go.focus(); } }
  }

  function hidePlan(): void {
    const host = document.getElementById('hplan') as PlanHost | null;
    if (!host || host.hidden || host.classList.contains('closing')) return;
    host.classList.remove('on');
    host.classList.add('closing');
    document.body.classList.remove('hplan-open');
    setTimeout(() => {
      host.hidden = true;
      host.classList.remove('closing');
    }, 220);
  }

  function onPlanClick(ev: MouseEvent): void {
    const el = (ev.target as Element | null)?.closest('[data-plan]') as HTMLElement | null;
    const host = document.getElementById('hplan') as PlanHost | null;
    if (!host) return;
    if (!el) {
      /* The scrim is the card's backdrop, not a control: a stray click on it
         must not close a plan the learner may be reading. */
      return;
    }
    const what = el.dataset.plan;
    const plan: StudyPlanRecord | null | undefined = host._plan ?? null;
    if (what === 'close') {
      markSeen();
      hidePlan();
      const tile = document.getElementById('hometoggle');
      if (tile) tile.focus();
      return;
    }
    /* One tap on the handle picks a section up; the same tap puts it down. */
    if (what === 'pick') {
      const id = el.dataset.id ?? '';
      if (pickedId === id) endPick(host, plan);
      else startPick(host, plan, id);
      return;
    }
    if (what === 'pick-off') { endPick(host, plan); return; }
    if (what === 'pick-up') { step(host, plan, -1); return; }
    if (what === 'pick-down') { step(host, plan, 1); return; }
    if (what === 'manual-off') {
      /* Back to the order the evidence gives. The plan itself carries the
         learner's order, so this asks the engine to put its own back rather
         than only forgetting the order on screen. */
      pickedId = null;
      manualOrder = null;
      if (plan) studyPlan.clearOrder(plan);
      paintPlan(plan ?? null);
      return;
    }
    /* The assessment is a section like the others, but opening it means opening
       the paper: the saved attempt is resumed, never restarted. */
    const openPanel = (panel: string | undefined): void => {
      hidePlan();
      if (!panel) return;
      openSection(panel);
      if (panel === 'lvlpanel') {
        ports.startCheck();
      }
    };
    if (what === 'open') {
      /* While a section is held, a tap on a row is the place it goes, not a
         request to open that row. Opening is what the tap means when nothing
         is held. */
      if (pickedId) { placeAt(host, plan, el.dataset.panel ?? ''); return; }
      markSeen();
      openPanel(el.dataset.panel);
      return;
    }
    if (what === 'go') {
      markSeen();
      /* "Start" starts the first section as the card now shows it, which for a
         learner who has set an order is theirs and not the engine's. */
      const first = plan && plan.sections && plan.sections[0];
      openPanel(first ? first.id : 'lvlpanel');
    }
  }

  /* Is the sign-in gate up? It is the page's other overlay, and it is the door:
     a learner who has not signed in, or whose session has run out, is looking
     at that form and nothing else. */
  function gateUp(): boolean {
    const gate = document.getElementById('auth');
    return !!gate && !gate.hidden;
  }

  /* Called when the gate opens or closes. A plan already on screen steps
     behind it - the card covered the form the learner had to fill in - and a
     plan that was held back is offered once the gate is gone. */
  function behindGate(up: boolean): void {
    if (up) { hidePlan(); return; }
    if (!lastData) return;
    maybePlan(lastData);
  }

  /* The plan asks to be looked at once per session, and only when Home is the
     page on screen: a card that opened over Chat would be a pop-up, not a
     dashboard. And never over the gate: this card is the only thing on the page
     that sits above everything, so it would cover the way in. */
  function maybePlan(s: HomeData): void {
    if (seenThisSession()) return;
    if (gateUp()) return;
    if (ports.panelsOpen() !== 'hpanel') return;
    /* Already on screen: refresh must not paint the same card again. */
    const host = document.getElementById('hplan');
    if (host && !host.hidden) return;
    showPlan(s);
  }

  /* ---- load + paint ----------------------------------------------------- */
  async function collect(): Promise<{path: PathSummary | null; grammar: GrammarRow[]; stories: StoryCatalogRow[]}> {
    /* Use only what is already in memory. The path, grammar and story panels
       read their files on open (or after a long idle delay); Home must not
       pull them at boot for a recommendation card. */
    const path = await ports.pathSummary();
    let grammar: GrammarRow[] = [];
    try { grammar = ports.grammarList(); } catch { /* the shelf is optional to Home */ }
    let stories: StoryCatalogRow[] = [];
    try { stories = ports.storiesCatalog(); } catch { /* same */ }
    return {path, grammar, stories};
  }

  async function refresh(force?: boolean): Promise<HomeData | null> {
    const box = body();
    if (!box) return null;
    if (!force && lastRender && Date.now() - lastRender < CACHE_MS && lastData) {
      return lastData;
    }
    if (busy) return busy;
    if (!lastData) {
      box.innerHTML = '<div class="hwrap"><div class="hskel" style="min-height:150px"></div>' +
        '<div class="hskel"></div><div class="hskel"></div></div>';
    }
    busy = (async () => {
      let aux;
      try { aux = await collect(); }
      catch (e) {
        console.warn('home:', e);
        aux = {path: null, grammar: [], stories: []};
      }
      const level = levelState();
      setTier(level.overall);
      const skills = skillRows(level);
      const goalRow = goal();
      const dates = activity();
      const wk = weekStats(dates);
      const path = aux.path;
      const rec = recommend(level, path, skills, aux);
      const weekly = ports.weeklySummary();
      const mastery = masteryTotal();
      const st = streak(dates);
      const data: HomeData = {
        path, level, skills, rec, weekly, mastery, streak: st, week: wk,
        goal: goalRow,
        study: ports.study().stats(),
        activity: dates,
        last: lastOpened(),
        due: reviewDue(),
      };
      lastData = data;
      /* Two columns, in reading order: the path the plan picks, then the
         evidence that it is working. They stack on a phone. */
      const html = '<div class="hwrap">' + hero(data) + statsStrip(data) + quickCards(data) +
        '<div class="hgrid2">' +
          '<section class="hcol hcol-path">' +
            '<div class="hsec"><span class="hsec-n" aria-hidden="true">01</span>' +
            '<div class="hsec-t"><b>مسیر یادگیری شما</b><span>قدم بعدی تو</span></div></div>' +
            recCard(data) + skillsCard(data) + '</section>' +
          '<section class="hcol hcol-progress">' +
            '<div class="hsec"><span class="hsec-n" aria-hidden="true">02</span>' +
            '<div class="hsec-t"><b>پیشرفت شما</b><span>قدم‌های کوچک، پیشرفت واقعی</span></div></div>' +
            weekCard(data) + '</section>' +
        '</div>' +
        slipCard() + achievements(data) + phase4Placeholder() + '</div>';
      box.innerHTML = html;
      bind(box);
      void loadPhase4();
      lastRender = Date.now();
      busy = null;
      /* The plan follows the result, whether or not the card is on screen: a
         retake is a new plan before anyone asks to see it, so Home never shows
         a card built from a result the learner has already replaced. */
      if (level.result) {
        const fresh = studyPlan.ensure(level.result as import('./studyPlan').PlanResult, accountId(), planContext(data));
        if (fresh && fresh.fingerprint !== shownPlan && shownPlan !== null) {
          clearSeen();
        }
      }
      maybePlan(data);
      return data;
    })();
    try { return await busy; }
    catch (e) {
      busy = null;
      box.innerHTML = '<div class="hempty">خانه الان نمی‌تواند رکوردهای شما را بخواند. بخش‌ها همچنان کار می‌کنند؛ برای تلاش دوباره خانه را باز کنید.</div>';
      throw e;
    }
  }

  /* Panels fill themselves lazily. Opening one from Home has to run the same
     on-open hook the toolbar uses, or a generated panel (the level check, the
     review list) appears empty. */
  function openSection(id: string): void {
    const hook = ports.panelHook(id);
    ports.openPanel(id, hook);
  }

  function closeHelp(root: HTMLElement): void {
    root.querySelectorAll<HTMLElement>('[data-help-panel]').forEach((p) => { p.hidden = true; });
    root.querySelectorAll('[data-help]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }

  function toggleHelp(root: HTMLElement, btn: HTMLElement): void {
    const panel = root.querySelector<HTMLElement>('[data-help-panel="' + btn.dataset.help + '"]');
    const opening = !!panel && panel.hidden;
    closeHelp(root);
    if (!panel || !opening) return;
    panel.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
  }

  function bind(root: HTMLElement): void {
    if (handlers.has(root)) return;
    handlers.add(root);
    /* The ? on a card head: one line, one card at a time, and the same control
       closes it again. It is a button rather than a title attribute because a
       touch screen never shows a title, and this page runs in a WebView. */
    root.addEventListener('click', (ev) => {
      const help = (ev.target as Element | null)?.closest('[data-help]') as HTMLElement | null;
      if (help && root.contains(help)) {
        toggleHelp(root, help);
        return;
      }
      const el = (ev.target as Element | null)?.closest('[data-home]') as HTMLElement | null;
      if (!el || !root.contains(el)) return;
      const what = el.dataset.home;
      if (what === 'goal') {
        editingGoal = !editingGoal;
        refresh(true);
        return;
      }
      if (what === 'goalset') {
        const m = Number(el.dataset.min);
        if (GOAL_MINUTES.indexOf(m) >= 0) write(GOAL_KEY, {minutes: m});
        editingGoal = false;
        refresh(true);
        return;
      }
      if (what === 'weekly') {

        ports.weeklyOpen(el.dataset.view === 'result' ? 'result' : 'quiz');
        return;
      }
      if (what === 'panel') {
        const p = el.dataset.panel;
        if (!p) return;
        openSection(p);
        return;
      }
      if (what === 'check') {
        openSection('lvlpanel');
        ports.startCheck();
        return;
      }
      if (what === 'plan') {
        /* Opened by hand, so it is not "asking" any more: the session flag is
           written here too, or closing Home and coming back would re-open it. */
        markSeen();
        showPlan(lastData);
        return;
      }
      if (what === 'rec') {
        start(lastData && lastData.rec);
      }
    });
    root.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      if (root.querySelector('[data-help-panel]:not([hidden])')) closeHelp(root);
    });
  }

  async function start(rec: Recommendation | null | undefined): Promise<void> {
    if (!rec || !rec.action) return;
    const a = rec.action;
    if (a.type === 'panel') {
      openSection(a.panel);
      if (a.panel === 'lvlpanel' && a.start) {
        ports.startCheck();
      }
      return;
    }
    if (a.type === 'grammar') {
      ports.openPanel('gpanel');
      ports.grammarOpen(a.id || '');


      return;
    }
    if (a.type === 'story') {
      if (!ports.storiesOpen(a.id || '')) ports.openPanel('stpanel');

      return;
    }
    if (a.type === 'path') {
      ports.pathResume();

      return;
    }
  }

  /* ---- views ------------------------------------------------------------ */
  function open(): void {
    if (ports.isKids()) return;

    if (ports.panelsOpen() === 'hpanel') {
      refresh(true);
      return;
    }
    ports.openPanel('hpanel', () => { void refresh(true); });
  }

  function openChat(): void {
    ports.closeAllPanels();
    const tile = document.getElementById('chattoggle');
    if (tile) tile.classList.add('on');
    const input = document.getElementById('input') as HTMLElement | null;
    if (input && window.matchMedia('(min-width: 700px)').matches) input.focus();
  }

  function paintChatTile(): void {
    const tile = document.getElementById('chattoggle');
    if (!tile) return;
    const on = !ports.panelsOpen();
    tile.classList.toggle('on', on);
    tile.setAttribute('aria-expanded', on ? 'true' : 'false');
  }

  function init(): void {
    const box = body();
    if (!box) return;
    window.addEventListener('fluentify:review-changed', () => {
      if (ports.panelsOpen() === 'hpanel') void refresh(true);
    });

      /* One close, two jobs: the Chat tile has to come back, and a plan card
         must not outlive the page it belongs to. The plan itself is kept. */
    ports.onPanelClose('hpanel', () => { paintChatTile(); markSeen(); hidePlan(); });

    const app = document.querySelector('.app');
    if (app && window.MutationObserver) {
      new MutationObserver(() => { paintChatTile(); }).observe(app, {attributes: true, attributeFilter: ['class']});
    }
    paintChatTile();

    /* Home is the adult landing view. It is opened once the shell is ready
       and again after a sign-in or a band change, but never over a section
       the learner has already opened. */
    const land = (force: boolean): void => {
      try {
        if (ports.isKids()) return;
        if (!force && ports.panelsOpen()) return;
        open();
      } catch { /* the auth card may still be up */ }
    };
    /* Home sits behind the loading screen, and the plan used to paint over it
       at 450ms, while the boot still counted to 100%. The card now opens half
       a second after the loading page has left the screen, never before. The
       timer is a safety net for a page with no boot element at all. */
    let landed = false;
    const landOnce = (): void => {
      if (landed) return;
      landed = true;
      /* Forced: this is the landing. The chatroom is the page's default
         panel, so `land(false)` found a panel already open and skipped Home,
         which left the plan waiting on a later refresh. */
      land(true);
      /* The plan is painted once, by refresh() through maybePlan(). Painting
         it here as well made the card appear and then reload a moment later. */
    };
    /* Polled, not event-only: the boot may leave before this listener is in
       place, and an event missed once left the card waiting for the safety
       timer. A 100ms poll costs nothing and cannot be missed. */
    const bootDone = (): boolean => document.body.dataset.boot === 'done';
    const afterBoot = (run: () => void): void => {
      if (bootDone()) { setTimeout(run, 500); return; }
      const poll = window.setInterval(() => {
        if (!bootDone()) return;
        window.clearInterval(poll);
        setTimeout(run, 500);
      }, 100);
    };
    afterBoot(landOnce);
    setTimeout(landOnce, 9000);
    document.addEventListener('fluentify:signed-in', () => land(false));
    document.addEventListener('fluentify:experience', () => {
      if (ports.panelsOpen() === 'hpanel') void refresh(true);
      else land(false);
    });
    /* The AI level-check review can finish minutes after the result was first
       painted. Ask the server's planner once more and repaint only when a new
       plan for this exact evaluation arrives; otherwise the local plan stays. */
    document.addEventListener('fluentify:level-ai', () => {
      if (!lastData) return;
      const ctx = planContext(lastData);
      studyPlan.refine(ctx.result as import('./studyPlan').PlanResult, accountId(), true).then((better) => {
        if (!better) return;
        const host = planHost();
        if (!host) return;
        paintPlan(better);
        shownPlan = better.fingerprint;
        if (!host.hidden) return;
        if (ports.panelsOpen() !== 'hpanel' || gateUp()) return;
        host.hidden = false;
        try { document.body.classList.add('hplan-open'); } catch { /* no body yet */ }
        requestAnimationFrame(() => host.classList.add('on'));
      }).catch(() => { /* keep the local plan */ });
    });
  }

  const api: HomeApi = {init, open, openChat, refresh, start, behindGate};
  return api;
}
