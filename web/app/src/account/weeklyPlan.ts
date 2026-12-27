/* The weekly study plan behind Account -> برنامه من -> برنامه هفتگی.
 *
 * It is built from the daily goal the learner already chose
 * (fluentify.home.goal.v1) and the last level check, so it needs no server
 * and works in the offline APK. The method follows evidence on how people
 * learn a language:
 *   - spacing: the daily goal is split into short sessions, one set per day,
 *     instead of one long block in the week;
 *   - retrieval practice: every day opens with a quick warm-up that asks the
 *     learner to recall words from the review deck before new material;
 *   - interleaving: grammar, vocabulary, listening, reading and speaking are
 *     mixed across the week rather than drilled as one block;
 *   - input and output: each day pairs receiving (reading, listening) with
 *     producing (speaking, writing);
 *   - light review near the weekend: Thursday and Friday carry review tasks,
 *     not new material;
 *   - deliberate practice: the weakest measured skill gets two extra slots.
 * The layout copies the landing page's weekly plan card: a time column with
 * the three session lengths and one column per day.
 */

export interface WeeklyPlanRow {
  minutes: number;
  tasks: string[];
}

export interface WeeklyPlan {
  days: string[];
  today: number;
  rows: WeeklyPlanRow[];
  week: number | null;
  level: string;
  weak: string | null;
}

export interface WeeklyLevelResult {
  overall?: string | null;
  skills?: Record<string, {share?: number | null; asked?: number; band?: string | null} | null | undefined>;
  [name: string]: unknown;
}

type PlanTier = 'basic' | 'core' | 'stretch';

/* The Iranian week, Saturday first: the same order the account page's own
   week bars and the landing page's weekly card use. */
const DAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

/* Three tiers: a beginner meets words and short sentences, a B1/B2 learner
   reads and listens in longer pieces, and a C1/C2 learner produces more. */
const TASKS: Record<PlanTier, {warm: string[]; main: string[]; review: string[]}> = {
  basic: {
    warm: ['واژه‌های تازه', 'مرور کارت‌ها', 'واژه‌های تازه', 'مرور کارت‌ها', 'واژه‌های تازه', 'مرور سبک', 'مرور هفته'],
    main: ['گرامر کوتاه', 'شنیدن کوتاه', 'داستان کوتاه', 'گرامر کوتاه', 'جمله‌سازی', 'شنیدن کوتاه', 'داستان کوتاه'],
    review: ['تمرین تلفظ', 'جمله‌سازی', 'گفت‌وگوی کوتاه', 'تمرین تلفظ', 'مرور کارت‌ها', 'مرور سبک', 'مرور هفته'],
  },
  core: {
    warm: ['مرور کارت‌ها', 'واژه‌های تازه', 'مرور کارت‌ها', 'واژه‌های تازه', 'مرور کارت‌ها', 'مرور سبک', 'مرور هفته'],
    main: ['گرامر کوتاه', 'شنیدن کوتاه', 'داستان کوتاه', 'تحلیل یک جمله', 'گفت‌وگوی کوتاه', 'خواندن کوتاه', 'داستان کوتاه'],
    review: ['تمرین تلفظ', 'تحلیل یک جمله', 'مرور کارت‌ها', 'گفت‌وگوی کوتاه', 'تمرین تلفظ', 'مرور سبک', 'مرور هفته'],
  },
  stretch: {
    warm: ['واژه‌های تازه', 'مرور کارت‌ها', 'واژه‌های تازه', 'مرور کارت‌ها', 'واژه‌های تازه', 'مرور سبک', 'مرور هفته'],
    main: ['گرامر پیشرفته', 'شنیدن بلند', 'داستان بلند', 'تحلیل یک جمله', 'گفت‌وگوی آزاد', 'کتاب خوانی', 'مرور هفته'],
    review: ['تمرین تلفظ', 'خلاصه‌نویسی', 'مرور کارت‌ها', 'گفت‌وگوی آزاد', 'تمرین نوشتن', 'مرور سبک', 'مرور هفته'],
  },
};

/* The slot a measured weak skill takes on Saturday and Tuesday. */
const WEAK_TASK: Record<string, string> = {
  grammar: 'گرامر کوتاه',
  vocabulary: 'واژه‌های تازه',
  reading: 'داستان کوتاه',
  listening: 'شنیدن کوتاه',
  writing: 'جمله‌سازی',
};

const SKILL_ORDER = ['grammar', 'vocabulary', 'reading', 'listening', 'writing'];
const GOAL_MINUTES = [5, 10, 15, 30, 60];

export function tierOf(level: string | null | undefined): PlanTier {
  const band = String(level || '').toUpperCase();
  if (band === 'PRE' || band === 'A1' || band === 'A2') return 'basic';
  if (band === 'C1' || band === 'C2') return 'stretch';
  return 'core';
}

export function weakestSkill(result: WeeklyLevelResult | null | undefined): string | null {
  if (!result || !result.skills || typeof result.skills !== 'object') return null;
  let best: string | null = null;
  let bestShare = 101;
  for (const name of SKILL_ORDER) {
    const row = result.skills[name];
    if (!row || typeof row !== 'object') continue;
    const asked = Number(row.asked || 0);
    const share = row.share;
    if (typeof share !== 'number' || !Number.isFinite(share)) continue;
    if (asked <= 0) continue;
    if (share < bestShare) {
      bestShare = share;
      best = name;
    }
  }
  return best;
}

/* The day each of the three session lengths gets, in minutes. The middle
   session always holds the main lesson, and the three add up to the daily
   goal so the card matches the goal set on the daily page. */
export function sessionMinutes(goalMinutes: number): [number, number, number] {
  const total = GOAL_MINUTES.indexOf(goalMinutes) >= 0 ? goalMinutes : 10;
  const warm = Math.max(1, Math.round(total / 6));
  const main = Math.max(1, Math.round(total / 2));
  const review = Math.max(1, total - warm - main);
  return [warm, main, review];
}

export function weekNumber(startedAt: string | undefined, now: Date = new Date()): number | null {
  if (!startedAt) return null;
  const at = new Date(startedAt).getTime();
  if (!Number.isFinite(at)) return null;
  const days = Math.floor((now.getTime() - at) / 86400000);
  if (days < 0) return 1;
  return Math.floor(days / 7) + 1;
}

export function buildWeeklyPlan(
  goalMinutes: number,
  result?: WeeklyLevelResult | null,
  startedAt?: string,
  now: Date = new Date(),
): WeeklyPlan {
  const level = result && result.overall ? String(result.overall).toUpperCase() : '';
  const set = TASKS[tierOf(level)];
  const warm = set.warm.slice();
  const main = set.main.slice();
  const review = set.review.slice();
  const weak = weakestSkill(result);
  if (weak) {
    const task = WEAK_TASK[weak];
    if (task) {
      main[0] = task;
      main[3] = task;
    }
  }
  const [warmMin, mainMin, reviewMin] = sessionMinutes(goalMinutes);
  return {
    days: DAYS.slice(),
    /* JS counts Sunday as 0; the Iranian week starts on Saturday. */
    today: (now.getDay() + 1) % 7,
    rows: [
      {minutes: warmMin, tasks: warm},
      {minutes: mainMin, tasks: main},
      {minutes: reviewMin, tasks: review},
    ],
    week: weekNumber(startedAt, now),
    level,
    weak,
  };
}
