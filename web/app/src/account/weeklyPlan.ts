/* The weekly study plan behind Account -> برنامه من -> برنامه هفتگی.
 *
 * It is built from the daily goal the learner already chose
 * (fluentify.home.goal.v1) and the last level check, so it needs no server
 * and works in the offline APK. The week follows a practical synthesis of
 * second-language learning research:
 *   - spaced practice: short daily sessions beat one long weekly block; a
 *     2022 meta-analysis found a medium-to-large benefit for spacing
 *     (Kim, Language Learning, doi:10.1111/lang.12479);
 *   - retrieval first: every day opens with quick recall from the review deck
 *     before new material, instead of rereading;
 *   - varied focus, not one block: Saturday learns, Sunday gets input,
 *     Monday produces, Tuesday mixes new and old, Wednesday targets the
 *     weakest skill, Thursday combines skills, and Friday stays light;
 *   - input and output balance (Nation's four strands): listening/reading and
 *     speaking/writing both appear every week, with feedback/review;
 *   - hybrid practice: focused work plus mixed review, which beat blocked or
 *     interleaved-only practice in a Cambridge SLA study (2020);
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
/* The week has a shape, and each day has one job:
   Saturday  start the week and learn new words;
   Sunday    take new input (listening, then reading);
   Monday    produce (speaking, then pronunciation);
   Tuesday   fix grammar and analyse one sentence;
   Wednesday work on the measured weak skill and write;
   Thursday  use the language in a whole story and summarise it;
   Friday    light review, the weekly quiz and the week's paragraph.
   Rows: warm = retrieval; main = the day's focus; review = consolidation
   or light input. Labels name a real section of the app, so a learner can
   open the app and start the task without guessing. */
const TASKS: Record<PlanTier, {warm: string[]; main: string[]; review: string[]}> = {
  basic: {
    warm: ['مرور کارت‌ها', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور سبک'],
    main: ['واژه‌های تازه', 'شنیدن کوتاه', 'گفت‌وگوی کوتاه', 'گرامر کوتاه', 'خواندن کوتاه', 'داستان کوتاه', 'آزمون هفتگی'],
    review: ['جمله‌سازی', 'تمرین تلفظ', 'واژه‌های تازه', 'جمله‌سازی', 'تمرین تلفظ', 'مرور کارت‌ها', 'استراحت'],
  },
  core: {
    warm: ['مرور کارت‌ها', 'واژه‌های تازه', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور سبک'],
    main: ['واژه‌های تازه', 'شنیدن کوتاه', 'گفت‌وگوی کوتاه', 'گرامر کوتاه', 'خواندن کوتاه', 'داستان کوتاه', 'آزمون هفتگی'],
    review: ['جمله‌سازی', 'خواندن کوتاه', 'تمرین تلفظ', 'تحلیل یک جمله', 'تمرین نوشتن', 'خلاصه‌نویسی', 'پاراگراف هفته'],
  },
  stretch: {
    warm: ['واژه‌های تازه', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور کارت‌ها', 'مرور سبک'],
    main: ['واژه‌های تازه', 'شنیدن بلند', 'گفت‌وگوی آزاد', 'گرامر پیشرفته', 'کتاب‌خوانی', 'داستان بلند', 'آزمون هفتگی'],
    review: ['جمله‌سازی', 'کتاب‌خوانی', 'تمرین نوشتن', 'تحلیل یک جمله', 'خلاصه‌نویسی', 'خلاصه‌نویسی', 'پاراگراف هفته'],
  },
};

/* The measured weak skill takes Tuesday's and Wednesday's focus slot, so the
   week spends two sessions on the skill the level check scored lowest. */
const WEAK_TASK: Record<string, string> = {
  grammar: 'گرامر کوتاه',
  vocabulary: 'واژه‌های تازه',
  reading: 'خواندن کوتاه',
  listening: 'شنیدن کوتاه',
  writing: 'تمرین نوشتن',
  speaking: 'گفت‌وگوی کوتاه',
};

const SKILL_ORDER = ['grammar', 'vocabulary', 'reading', 'listening', 'writing', 'speaking'];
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
      main[3] = task;
      main[4] = task;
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
