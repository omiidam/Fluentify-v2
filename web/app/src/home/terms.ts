/* ---- the Home dictionary, in TypeScript --------------------------------
 * One term, one Persian, in one place. Every card title, glance label, skill
 * name, insight heading, action and study-plan string on the adults Home page
 * comes from here. Copied verbatim from web/home.terms.js; the tier rules are
 * unchanged: full (A1-A2), balanced (B1-B2 and no assessment yet), light (C1-C2).
 */

export type HomeTier = 'full' | 'balanced' | 'light';

export interface HomeTerm {
  en: string;
  fa: string;
  hint?: string;
  always?: boolean;
}

export type HomeTermsTable = Record<string, HomeTerm>;

export const T: HomeTermsTable = {
  /* ---- page and section titles ---------------------------------------- */
  week: {
    en: 'این هفته', fa: 'این هفته',
    hint: 'فعالیت هفت روز گذشته و هدف هفتگی شما.',
  },
  skills: {
    en: 'نقشهٔ مهارت‌ها', fa: 'نقشهٔ مهارت‌ها', always: true,
    hint: 'سطح هر مهارت از پاسخ‌های سنجش خودش می‌آید. نوشتن و گفتار تمرین‌اند، نه سطح CEFR.',
  },
  review: {
    en: 'صف مرور', fa: 'صف مرور',
    hint: 'واژه‌هایی که ذخیره کرده‌اید. وقتی موعد مرورشان برسد، اینجا می‌آیند.',
  },
  milestones: {
    en: 'دستاوردها', fa: 'دستاوردها',
    hint: 'از کارهای واقعی که کامل کرده‌اید ساخته می‌شود، نه از زمان سپری‌شده.',
  },
  plan: {
    en: 'برنامهٔ مطالعه', fa: 'برنامهٔ مطالعه', always: true,
    hint: 'از نتیجهٔ سنجش سطح ساخته می‌شود و می‌گوید از کدام بخش شروع کنید.',
  },

  /* ---- the glance strip ----------------------------------------------- */
  level: {
    en: 'سطح', fa: 'سطح',
    hint: 'آخرین سطح CEFR که سنجش به شما داده است.',
  },
  streak: {
    en: 'روزهای پیاپی', fa: 'روزهای پیاپی', always: true,
    hint: 'روزهایی که پشت سر هم کاری انجام داده‌اید. امروز بدون فعالیت، زنجیره را نمی‌شکند.',
  },

  /* ---- the six skills ------------------------------------------------ */
  'skill.grammar': { en: 'گرامر', fa: 'گرامر' },
  'skill.vocabulary': { en: 'واژگان', fa: 'واژگان' },
  'skill.reading': { en: 'خواندن', fa: 'خواندن' },
  'skill.listening': { en: 'شنیداری', fa: 'شنیداری' },
  'skill.writing': { en: 'نوشتن', fa: 'نوشتن' },
  'skill.speaking': { en: 'گفتاری', fa: 'گفتاری' },
  'skill.starting point': { en: 'نقطهٔ شروع', fa: 'نقطهٔ شروع' },
  'skill.your course': { en: 'مسیر تو', fa: 'مسیر تو' },
  'skill.next step': { en: 'قدم بعدی', fa: 'قدم بعدی' },

  /* ---- the study-plan overlay ---------------------------------------- */
  'plan.title': { en: 'برنامهٔ مطالعهٔ اختصاصی', fa: 'برنامهٔ مطالعهٔ اختصاصی' },
  'plan.provisional': { en: 'برنامهٔ موقت', fa: 'برنامهٔ موقت' },
  'plan.from': { en: 'از نتیجهٔ سنجش سطح', fa: 'از نتیجهٔ سنجش سطح' },
  'plan.start': { en: 'شروع یادگیری', fa: 'شروع یادگیری' },
  'plan.resume': { en: 'ادامهٔ سنجش', fa: 'ادامهٔ سنجش' },
  'plan.take': { en: 'سنجش سطح', fa: 'سنجش سطح' },
  'plan.empty': {
    en: 'برنامهٔ اختصاصی از نتیجهٔ سنجش سطح ساخته می‌شود.',
    fa: 'برنامهٔ اختصاصی از نتیجهٔ سنجش سطح ساخته می‌شود.',
  },


  /* ---- long Home notes (Persian counterparts, shown at every tier) ---- */
  'note.weeklyDone': {
    en: 'مرور کامل شده است', fa: 'مرور این هفته کامل است: {r} پاسخ درست از {t}.', always: true,
  },
  'note.weeklyOpen': {
    en: 'مرور باز است', fa: 'مرور این هفته باز است.', always: true,
  },
  'note.weeklyFriday': {
    en: 'مرور هفتگی جمعه باز می‌شود', fa: 'مرور هفتگی جمعه ساعت ۹ صبح باز می‌شود.', always: true,
  },
  'note.goalDone': {
    en: 'هدف کامل شده است', fa: 'هدف امروز کامل شده است.', always: true,
  },
  'note.goalLeft': {
    en: 'هنوز مانده است', fa: '{n} دقیقه تا هدف امروز مانده است.', always: true,
  },
  'note.skillNotAsked': { en: 'پرسیده نشد', fa: 'در آخرین سنجش پرسیده نشد.', always: true },
  'note.skillAsked': { en: 'پرسیده شد', fa: '{share}% از بانک · {n} پرسش پرسیده شد.', always: true },
  'note.skillUnsettled': { en: 'سطح مشخص نیست', fa: '{n} پاسخ داده شد · سطح هنوز مشخص نیست.', always: true },
  'note.skillWritten': { en: 'تکالیف نوشتاری', fa: 'با معیار سنجیده شد · {n} تکلیف نوشتاری.', always: true },
  'note.skillNoWritten': { en: 'تکلیف نوشتاری نبود', fa: 'در آخرین سنجش تکلیف نوشتاری نبود.', always: true },
  'note.skillSpoken': { en: 'تکالیف گفتاری', fa: '{n} تکلیف گفتاری با خودارزیابی انجام شد.', always: true },
  'note.skillNoSpoken': { en: 'سنجیده نشد', fa: 'سنجیده نشد · فقط خودارزیابی.', always: true },
  'note.recGrammar': {
    en: 'قدم بعدی: گرامر', fa: 'در آخرین سنجش، گرامر در سطح {band} بود ({share}% از بانک). این درس هم‌سطح یا پایین‌تر از سطح شماست؛ قدم بعدی است، نه پرش.', always: true,
  },
  'note.recVocab': {
    en: 'قدم بعدی: واژگان', fa: 'واژگان در آخرین سنجش پایین‌ترین بخش بود. واژه‌ها بر اساس سطح گروه‌بندی می‌شوند و آن‌هایی که ذخیره می‌کنید در مرور می‌مانند.', always: true,
  },
  'note.recReading': {
    en: 'قدم بعدی: خواندن', fa: 'خواندن در آخرین سنجش {band} بود. این داستان نزدیک‌ترین سطح به شماست و سه مجموعه پرسش دارد.', always: true,
  },
  'note.recListening': {
    en: 'قدم بعدی: شنیداری', fa: 'شنیدن در آخرین سنجش پایین‌ترین بخش بود ({share}% از بانک). این تمرین با مکالمه‌های واقعی در سطح شما شروع می‌شود.', always: true,
  },
  'note.recWriting': {
    en: 'قدم بعدی: نوشتن', fa: 'نوشتن با معیار در سطح {band} سنجیده شد. این درس تمرین نوشتاری دارد؛ تنها تمرینی که شاهد نوشتاری می‌سازد.', always: true,
  },
  'note.recCourse': {
    en: 'قدم بعدی: ادامهٔ درس', fa: 'هیچ بخشی به‌وضوح عقب نیست. در سطح {band} ادامه بدهید؛ درس بعدیِ ردشده در مسیر شماست.', always: true,
  },
  'note.recStep': {
    en: 'قدم بعدی', fa: 'یک درس کوتاه در سطح شما که هنوز کامل نشده است.', always: true,
  },
  'note.recReady': {
    en: 'آماده است', fa: 'هنوز درسِ دامنه‌ای آماده نیست. سنجش سطح، شما را در جای درست می‌گذارد و مسیر را باز می‌کند.', always: true,
  },

};
export const SECTION_FA: Record<string, string> = {
  gpanel: 'گرامر',
  vpanel: 'واژگان',
  rdpanel: 'خواندن',
  lpanel: 'شنیداری',
  dpanel: 'انگلیسی امروز',
  stpanel: 'داستان‌ها',
  fpanel: 'جمله‌ها',
  bpanel: 'کتاب‌ها',
  pathpanel: 'مسیر یادگیری',
  lvlpanel: 'سنجش سطح',
  rpanel: 'مرور',
};
export const WHY_FA: Record<string, string> = {
  grammar: 'این درس در سطح شما یا پایین‌تر از آن است، پس قدم بعدی است نه پرش.',
  vocabulary: 'واژه‌ها پایین‌ترین مهارت شما بودند؛ همین تمرین آن را می‌سازد.',
  reading: 'این داستان نزدیک‌ترین سطح به شما را دارد و پرسش هم دارد.',
  listening: 'شنیدن ضعیف‌ترین مهارت شما بود؛ این تمرین از همان سطح شروع می‌کند.',
  writing: 'نوشتن با معیار سنجیده شده است؛ این درس تمرین نوشتن دارد.',
  'starting point': 'برای شروع، اول سطح خودتان را بسنجید؛ پنج دقیقه وقت می‌برد.',
  'your course': 'هیچ مهارتی عقب نیست؛ درس بعدی مسیر را ادامه بدهید.',
  'next step': 'یک درس کوتاه در سطح شما که هنوز کامل نشده است.',
};
const ORDER: Record<string, number> = {PRE: 0, A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6};

/** How much Persian this learner needs. Not a language test: a lookup. */
export function tierFor(band: string | null | undefined): HomeTier {
  const b = String(band == null ? '' : band).toUpperCase();
  if (!(b in ORDER)) return 'balanced';
  if ((ORDER[b] ?? 99) <= (ORDER['A2'] ?? 2)) return 'full';
  if ((ORDER[b] ?? 99) <= (ORDER['B2'] ?? 4)) return 'balanced';
  return 'light';
}

export function getTerm(key: string): HomeTerm {
  return T[key] || {en: String(key || ''), fa: ''};
}

/** The Persian to print for this term, or '' for none. Home is fully Persian
    at every level now, so `tier` no longer hides any line. */
export function faFor(key: string, _tier?: HomeTier): string {
  void _tier;
  const term = getTerm(key);
  if (!term.fa) return '';
  return term.fa;
}

/** The one-line explanation the ? control shows, or '' for none. */
export function hintFor(key: string, _tier?: HomeTier): string {
  void _tier;
  const term = getTerm(key);
  if (!term.hint) return '';
  return term.hint;
}

/** The Persian for a section id the study plan lists. */
export function sectionFa(id: string): string {
  return SECTION_FA[id] || '';
}

/** The Persian for a recommendation's skill label. */
export function whyFa(skill: string | null | undefined): string {
  return WHY_FA[String(skill || '').toLowerCase()] || '';
}

export const HomeTerms = {get: getTerm, faFor, hintFor, tierFor, sectionFa, whyFa, SECTION_FA, WHY_FA, T};
