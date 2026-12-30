'use strict';

/* Approved destination registry. Only panels that exist in the shipped
   Fluentify page are accepted; arbitrary URLs and unknown paths are rejected.
   The frontend receives a structured action and opens the panel with the
   existing Panels/openSection router. */

const PANELS = {
  hpanel: { toggle: 'hometoggle', title: 'Home', title_fa: 'خانه', audience: ['adult'], aliases: ['home', 'خانه'] },
  dpanel: { toggle: 'dtoggle', title: "Today's English", title_fa: 'انگلیسی امروز', audience: ['adult'], aliases: ['today', 'daily', 'انگلیسی امروز'] },
  vpanel: { toggle: 'vtoggle', title: 'Vocabulary', title_fa: 'واژگان', audience: ['adult', 'kids'], aliases: ['vocabulary', 'vocab', 'words', 'واژگان'] },
  gpanel: { toggle: 'gtoggle', title: 'Grammar', title_fa: 'گرامر', audience: ['adult'], aliases: ['grammar', 'گرامر'] },
  fpanel: { toggle: 'ftoggle', title: 'Phrases / Say', title_fa: 'جمله‌ها', audience: ['adult'], aliases: ['phrases', 'sentences', 'say', 'جمله‌ها'] },
  lpanel: { toggle: 'ltoggle', title: 'Listening', title_fa: 'شنیداری', audience: ['adult'], aliases: ['listening', 'listen', 'شنیداری'] },
  rdpanel: { toggle: 'rdtoggle', title: 'Reading Strategies', title_fa: 'راهبردهای خواندن', audience: ['adult'], aliases: ['reading', 'راهبردهای خواندن', 'خواندن'] },
  stpanel: { toggle: 'stoggle', title: 'Stories', title_fa: 'داستان‌های کم‌حجم', audience: ['adult'], aliases: ['stories', 'story', 'داستان'] },
  bpanel: { toggle: 'btoggle', title: 'Books', title_fa: 'کتاب‌ها', audience: ['adult'], aliases: ['books', 'book', 'کتاب'] },
  npanel: { toggle: 'ntoggle', title: 'Word Analysis', title_fa: 'تحلیل واژه', audience: ['adult'], aliases: ['analysis', 'word analysis', 'تحلیل واژه'] },
  lvlpanel: { toggle: 'lvltoggle', title: 'Level Assessment', title_fa: 'سنجش سطح', audience: ['adult'], aliases: ['level', 'level check', 'assessment', 'سطح', 'آزمون سطح'] },
  pathpanel: { toggle: 'pathtoggle', title: 'Learning Path', title_fa: 'مسیر یادگیری', audience: ['adult'], aliases: ['path', 'learning path', 'course', 'مسیر یادگیری'] },
  acpanel: { toggle: 'actoggle', title: 'Account', title_fa: 'حساب کاربری', audience: ['adult', 'kids'], aliases: ['account', 'profile', 'settings', 'حساب', 'تنظیمات'] },
  rpanel: { toggle: 'rtoggle', title: 'Review', title_fa: 'مرور', audience: ['adult'], aliases: ['review', 'مرور'] },
  prpanel: { toggle: null, title: 'Practice', title_fa: 'تمرین', audience: ['adult'], aliases: ['practice', 'تمرین'] },
  wqpanel: { toggle: null, title: 'Weekly Quiz', title_fa: 'آزمون هفتگی', audience: ['adult'], aliases: ['weekly quiz', 'quiz', 'آزمون هفتگی'] },
  kpanel: { toggle: 'kidstoggle', title: 'Kids Home', title_fa: 'خانهٔ کودک', audience: ['kids'], aliases: ['kids home', 'kids', 'بازی کودک'] },
  hqpanel: { toggle: 'hqtoggle', title: 'Hero Quest', title_fa: 'هیرو کوئست', audience: ['kids'], aliases: ['hero quest', 'هیرو کوئست'] },
  wrqpanel: { toggle: 'wrqtoggle', title: 'Word Quest', title_fa: 'ورلد کوئست', audience: ['kids'], aliases: ['word quest', 'ورلد کوئست'] },
  cwpanel: { toggle: 'cwtoggle', title: 'Crossword', title_fa: 'جدول کلمات', audience: ['kids'], aliases: ['crossword', 'جدول'] },
  krpanel: { toggle: null, title: 'Kids Review', title_fa: 'مرور کودک', audience: ['kids'], aliases: ['kids review', 'مرور کودک'] },
  sbpanel: { toggle: null, title: 'Sentence Builder', title_fa: 'جمله‌ساز', audience: ['kids'], aliases: ['sentence builder', 'جمله‌ساز'] },
  kspanel: { toggle: null, title: 'Story Maker', title_fa: 'داستان‌ساز', audience: ['kids'], aliases: ['story maker', 'داستان‌ساز'] },
  ksaypanel: { toggle: null, title: 'Say and Hear', title_fa: 'بگو و بشنو', audience: ['kids'], aliases: ['say and hear', 'بگو و بشنو'] },
  kppanel: { toggle: null, title: 'Kids Practice', title_fa: 'تمرین کودک', audience: ['kids'], aliases: ['kids practice', 'تمرین کودک'] },
};

function norm(value) {
  return String(value == null ? '' : value).toLowerCase()
    .replace(/[._/]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function resolveDestination(destination) {
  const raw = norm(destination);
  if (!raw) return null;
  if (PANELS[raw]) return raw;
  for (const [id, meta] of Object.entries(PANELS)) {
    if (meta.aliases.some((alias) => norm(alias) === raw)) return id;
  }
  return null;
}

function navigateToPage(user, args) {
  const raw = args && (args.destination || args.panel || args.page);
  const panelId = resolveDestination(raw);
  if (!panelId) {
    const err = new Error('That destination is not in the approved Fluentify panel list.');
    err.code = 'unknown_destination';
    throw err;
  }
  const meta = PANELS[panelId];
  const audience = user && user.audience === 'kids' ? 'kids' : 'adult';
  if (!meta.audience.includes(audience)) {
    const err = new Error(audience === 'kids'
      ? 'That section is not available in the Kids experience.'
      : 'That section is only available in the Kids experience.');
    err.code = 'route_not_allowed_for_audience';
    throw err;
  }
  return {
    requested: true,
    navigation_performed: false,
    panel: panelId,
    toggle: meta.toggle,
    title: meta.title,
    title_fa: meta.title_fa,
    audience,
    action: { type: 'navigate', panel: panelId, toggle: meta.toggle, title: meta.title, title_fa: meta.title_fa },
  };
}

module.exports = { PANELS, resolveDestination, navigateToPage };
