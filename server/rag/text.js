'use strict';

/* Text helpers for the Fluentify RAG pipeline.
   Token estimation is approximate but used everywhere consistently: chunking,
   relevance checks, and the context budget. */

const crypto = require('crypto');

const PERSIAN_RE = /[\u0600-\u06FF]/g;
const PERSIAN_TEST = /[\u0600-\u06FF]/;

/* Approximate tokens for mixed English/Persian text. English is about 4
   characters per token; Persian is closer to 2 characters per token. */
function estimateTokens(text) {
  const s = String(text || '');
  let ascii = 0;
  let other = 0;
  for (const ch of s) {
    if (ch.codePointAt(0) <= 0x7f) ascii += 1;
    else other += 1;
  }
  return Math.max(1, Math.ceil(ascii / 4 + other / 2));
}

/* Fold Persian/Arabic variants and accents for search and FTS indexing. */
function normalizeSearchText(text) {
  return String(text == null ? '' : text)
    .normalize('NFKC')
    .replace(/[\u064A\u0649\u06D2]/g, '\u06CC') // Arabic/Persian yeh
    .replace(/[\u0643]/g, '\u06A9')             // Arabic kaf
    .replace(/[\u0629]/g, '\u0647')             // teh marbuta
    .replace(/[\u0623\u0625\u0622]/g, '\u0627') // alef variants
    .replace(/[\u064B-\u065F\u0670]/g, '')      // harakat
    .replace(/\u0640/g, '')                     // tatweel
    .replace(/\u200C/g, ' ')                    // ZWNJ
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06F0))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function stemToken(token) {
  if (!/^[a-z0-9-]+$/.test(token) || token.length <= 3) return token;
  if (/ies$/.test(token)) return token.slice(0, -3) + 'y';
  if (/ss$/.test(token) || /us$/.test(token) || /is$/.test(token)) return token;
  if (/s$/.test(token)) return token.slice(0, -1);
  return token;
}

function tokenizeSearch(text) {
  return normalizeSearchText(text)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(stemToken);
}

function detectLanguage(text) {
  const s = String(text || '');
  const persian = (s.match(PERSIAN_RE) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  if (!persian && !latin) return 'unknown';
  if (persian > 0 && latin > 0) return 'mixed';
  return persian > 0 ? 'fa' : 'en';
}

const EN_STOP = new Set((
  'a an the is are am was were be been being do does did doing have has had having ' +
  'i me my you your we our they their it its this that these those of to in on at by for with from about as into ' +
  'and or but if then than so not no yes can could should would will shall may might must ' +
  'what which who whom whose when where why how there here please tell show give explain ' +
  'find access get go make use works work need want any some all one two ' +
  'included include includes contain contains fluentify fluenty app application feature features'
).split(/\s+/).map(stemToken));

const FA_STOP = new Set([
  'ایا', 'است', 'هست', 'در', 'به', 'از', 'برای', 'با', 'من', 'تو', 'او', 'ما', 'شما',
  'آنها', 'اون', 'این', 'آن', 'که', 'رو', 'را', 'یه', 'یک', 'و', 'یا', 'چه', 'چی',
  'چیه', 'چیست', 'کجاست', 'کجا', 'چطور', 'چگونه', 'چرا', 'کی', 'کدام', 'می', 'تونم',
  'میتونم', 'کنم', 'میشه', 'میشود', 'بشه', 'لطفا', 'بگو', 'توضیح', 'بده', 'تفاوت',
  'بین', 'مال', 'وجود', 'داره', 'دارم', 'بدم', 'بدهم', 'انجام', 'بخش', 'قابلیت',
  'هایی', 'ده', 'خاصی', 'فقط', 'کاربران', 'نسخه', 'برنامه',
  'ها', 'های', 'هایم', 'هایت', 'هایش', 'هستند', 'هستیم', 'هستین',
  'نیست', 'نیستند', 'باشد', 'شود', 'شده', 'بود', 'دارد', 'دارند', 'ندارد',
  'باز', 'بسته', 'کنید', 'بکنید', 'بکنم', 'میتوان', 'میتوانم', 'میتونی',
]);

/* Small static expansion map. It never replaces the original query. It only
   adds likely English technical terms to keyword search so Persian questions
   can match English Knowledge Base wording in FTS. */
const EXPANSIONS = [
  [['لغات', 'واژگان', 'واژه', 'کلمات', 'لغت'], ['vocabulary', 'words']],
  [['تعیین سطح', 'تعیین‌سطح', 'آزمون سطح', 'سطح سنجی'], ['level', 'assessment', 'placement']],
  [['برنامه مطالعاتی', 'برنامه مطالعه', 'پلن مطالعاتی'], ['study', 'plan']],
  [['پرمیوم', 'ویژه', 'طلایی'], ['premium']],
  [['رایگان'], ['free']],
  [['پیشرفت'], ['progress']],
  [['حساب', 'حساب کاربری', 'اکانت'], ['account']],
  [['داستان', 'داستان‌ها'], ['stories']],
  [['گرامر', 'دستور زبان'], ['grammar']],
  [['شنیداری', 'شنیدن', 'گوش دادن'], ['listening']],
  [['خواندن', 'مطالعه'], ['reading']],
  [['تمرین', 'تمرینات'], ['exercises', 'practice']],
  [['تلفظ', 'صحبت کردن', 'گفتار'], ['speaking', 'pronunciation']],
  [['کتاب', 'کتاب‌ها'], ['books']],
  [['مرور', 'بررسی'], ['review']],
  [['امروز'], ['today']],
  [['کودکان', 'کودک', 'بچه'], ['kids']],
  [['بزرگسالان', 'بزرگسال'], ['adults']],
  [['مسیر یادگیری'], ['learning', 'path']],
  [['هدف', 'اهداف'], ['goals']],
  [['واژه‌نامه', 'دیکشنری'], ['dictionary', 'lexicon']],
  [['vocabulary'], ['vocab']],
  [['فقط'], ['only']],
  [['مهارت', 'مهارت‌ها', 'مهارتهایی', 'آموزش', 'اموزش'], ['skills', 'learning']],
  [['آپلود', 'اپلود'], ['upload']],
  [['دانلود'], ['download']],
  [['فایل'], ['file']],
  [['پرداخت'], ['payment']],
  [['خرید'], ['purchase', 'buy']],
  [['حذف'], ['delete']],
  [['اعلان'], ['notification']],
  [['آفلاین', 'افلاین'], ['offline']],
  [['همگام', 'همگام سازی'], ['sync']],
  [['چاپ'], ['print']],
  [['مدرک'], ['certificate']],
  [['والدین'], ['parent']],
  [['ویدیو'], ['video']],
  [['تصویر'], ['image']],
  [['پشتیبانی'], ['support']],
  [['معلم'], ['teacher']],
  [['رمز'], ['password']],
  [['ایمیل'], ['email']],
  [['ورود'], ['login']],
  [['ثبت نام'], ['register']],
  [['قیمت'], ['price']],
];

function queryExpansion(normalized) {
  const out = [];
  for (const [faTerms, enTerms] of EXPANSIONS) {
    if (faTerms.some((term) => normalized.includes(normalizeSearchText(term)))) {
      for (const term of enTerms) out.push(term);
    }
  }
  return Array.from(new Set(out));
}

function normalizeQuery(raw, opts = {}) {
  const original = String(raw == null ? '' : raw).trim().slice(0, 2000);
  const normalized = normalizeSearchText(original);
  const rawTokens = tokenizeSearch(original);
  const tokens = [];
  const seen = new Set();
  for (const token of rawTokens) {
    if (EN_STOP.has(token) || FA_STOP.has(token)) continue;
    if (token.length < 2 && !/\d/.test(token)) continue;
    if (seen.has(token)) continue;
    seen.add(token);
    tokens.push(token);
  }
  const expand = opts.expand !== false && process.env.RAG_QUERY_EXPANSION !== '0';
  const expandedPhrases = expand ? queryExpansion(normalized) : [];
  const expandedTokens = expandedPhrases
    .flatMap((phrase) => tokenizeSearch(phrase))
    .filter((t) => !EN_STOP.has(t) && !FA_STOP.has(t));
  return {
    original,
    normalized,
    tokens,
    expanded: expandedPhrases,
    keywordTokens: Array.from(new Set([...tokens, ...expandedTokens])),
    language: detectLanguage(original),
  };
}

const APP_TERMS = [
  'fluentify', 'fluenty', 'fluent', 'app', 'application', 'feature', 'section', 'panel',
  'button', 'menu', 'header', 'tab', 'premium', 'free', 'subscription', 'account',
  'vocabulary', 'grammar', 'listening', 'reading', 'speaking', 'writing', 'stories',
  'story', 'books', 'book', 'review', 'level', 'assessment', 'placement', 'study plan',
  'learning path', 'goals', 'today', 'progress', 'kids', 'adult', 'adults', 'quiz',
  'exam', 'exercise', 'sentence analyzer', 'ai', 'tutor', 'chat', 'login', 'sign in',
  'sign-in', 'profile', 'settings', 'store', 'market', 'token', 'tokens', 'speech',
  'microphone', 'voice', 'tinyasr', 'sync', 'android', 'apk', 'web', 'website',
  'upload', 'download', 'file', 'pdf', 'image', 'video', 'payment', 'pay', 'buy', 'purchase',
  'refund', 'delete', 'offline', 'notification', 'dark mode', 'theme', 'print', 'certificate',
  'parent', 'report', 'planned', 'implemented', 'available', 'support', 'human', 'teacher',
  'password', 'email', 'login', 'register', 'profile', 'settings', 'price', 'pricing',
  'assistant', 'tutor', 'dictionary', 'lexicon', 'pronunciation', 'sentences', 'today',
  'بخش', 'قابلیت', 'ویژگی', 'امکانات', 'نسخه', 'پرمیوم', 'ویژه', 'رایگان', 'برنامه',
  'آپلود', 'دانلود', 'پرداخت', 'خرید', 'لغو', 'حذف', 'اعلان', 'حالت شب', 'آفلاین', 'همگام',
  'چاپ', 'مدرک', 'والدین', 'گزارش', 'ویدیو', 'تصویر', 'فایل', 'پشتیبانی', 'معلم', 'رمز',
  'ایمیل', 'ورود', 'ثبت نام', 'پروفایل', 'قیمت', 'دیکشنری', 'واژه‌نامه', 'تلفظ', 'جمله',
  'حساب', 'تنظیمات', 'کجاست', 'چطور', 'چگونه', 'آیا', 'لغات', 'واژگان', 'گرامر',
  'شنیداری', 'خواندن', 'داستان', 'کتاب', 'مرور', 'پیشرفت', 'سطح', 'تعیین سطح',
  'آزمون', 'تمرین', 'تلفظ', 'کودک', 'کودکان', 'بزرگسال', 'بزرگسالان', 'چت', 'فلوئنتی',
  'فلوئنتی', 'اپلیکیشن', 'برنامه مطالعاتی', 'مسیر یادگیری', 'حساب کاربری', 'فروشگاه',
];

function looksLikeAppQuestion(text) {
  const normalized = normalizeSearchText(text);
  return APP_TERMS.some((term) => normalized.includes(normalizeSearchText(term)));
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text || '')).digest('hex');
}

function cleanWhitespace(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* Redact credential-like assignments before text enters the index. */
function sanitizeIndexText(text) {
  return cleanWhitespace(text)
    .replace(/(api[_-]?key|password|passwd|secret|access[_-]?token|refresh[_-]?token|authorization)\s*[:=]\s*["']?[^\s"'`]{4,}/gi,
      '$1: [redacted]')
    .replace(/\b(?:sk|ir|ev|ak)-[A-Za-z0-9_-]{16,}\b/g, '[redacted]');
}

function extractFeatureMetadata(markdown) {
  const text = String(markdown || '');
  const match = /```json\s*\r?\n([\s\S]*?)\r?\n```\s*/i.exec(text);
  if (!match) return { meta: null, body: text };
  let parsed = null;
  try { parsed = JSON.parse(match[1]); } catch (e) { return { meta: null, body: text }; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { meta: null, body: text };
  if (!parsed.feature_id && !parsed.implementation_status && !parsed.capabilities) {
    return { meta: null, body: text };
  }
  return { meta: parsed, body: (text.slice(0, match.index) + text.slice(match.index + match[0].length)).trim() };
}

function markdownSections(markdown, fallbackTitle) {
  const { meta, body } = extractFeatureMetadata(markdown);
  const lines = body.split('\n');
  let title = fallbackTitle || '';
  let inFence = false;
  let parentH2 = '';
  const sections = [];
  let current = null;
  const push = () => {
    if (current && current.content.trim()) sections.push(current);
  };
  const start = (name) => {
    push();
    current = { title: cleanWhitespace(name), content: '' };
  };
  for (const line of lines) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    const h = !inFence && /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) {
      const level = h[1].length;
      const name = cleanWhitespace(h[2].replace(/`/g, ''));
      if (level === 1) {
        if (!title) title = name;
        continue;
      }
      if (level === 2) {
        parentH2 = name;
        start(name);
        continue;
      }
      if (level === 3) {
        start(parentH2 && parentH2 !== name ? `${parentH2} — ${name}` : name);
        continue;
      }
      if (current) current.content += `\n${line}`;
      continue;
    }
    if (!current) start('Overview');
    current.content += `${line}\n`;
  }
  push();
  if (!title) title = fallbackTitle || 'Untitled';
  return { title, meta, sections };
}

function flattenValue(value, depth = 0) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    if (value.every((v) => typeof v !== 'object' || v === null)) {
      return value.map((v) => `- ${flattenValue(v, depth + 1)}`).filter(Boolean).join('\n');
    }
    return value.map((v, i) => {
      const name = (v && (v.title || v.name || v.id)) || `${i + 1}`;
      return `Record ${name}:\n${flattenValue(v, depth + 1)}`;
    }).join('\n\n');
  }
  const out = [];
  for (const [key, val] of Object.entries(value)) {
    if (val === null || val === undefined) continue;
    if (typeof val === 'object') {
      out.push(`${key}:\n${flattenValue(val, depth + 1)}`);
    } else {
      out.push(`${key}: ${String(val).trim()}`);
    }
  }
  return out.join('\n');
}

function jsonSections(data, fallbackTitle) {
  const title = (data && typeof data === 'object' && !Array.isArray(data) &&
    (data.name || data.title)) || fallbackTitle || 'JSON Document';
  const meta = (data && typeof data === 'object' && !Array.isArray(data) && data.feature_id) ? data : null;
  const sections = [];
  if (Array.isArray(data)) {
    data.forEach((item, i) => {
      const name = (item && (item.title || item.name || item.id)) || `Record ${i + 1}`;
      const content = flattenValue(item);
      if (content.trim()) sections.push({ title: String(name), content });
    });
  } else if (data && typeof data === 'object') {
    for (const [key, value] of Object.entries(data)) {
      if (['feature_id', 'name', 'category', 'description', 'target_users', 'implementation_status',
        'availability', 'navigation_path', 'capabilities', 'user_inputs', 'outputs',
        'related_features', 'limitations', 'source_files'].includes(key)) continue;
      let content = '';
      if (Array.isArray(value) && value.some((v) => v && typeof v === 'object')) {
        value.forEach((item, i) => {
          const name = (item && (item.title || item.name || item.id)) || `Record ${i + 1}`;
          const block = flattenValue(item);
          if (block.trim()) content += `### ${name}\n${block}\n\n`;
        });
      } else {
        content = flattenValue(value);
      }
      if (content.trim()) sections.push({ title: String(key), content: cleanWhitespace(content) });
    }
  }
  return { title, meta, sections };
}

function featureProfileSection(meta) {
  if (!meta) return null;
  const lines = [];
  const add = (label, value) => {
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value)) {
      if (!value.length) return;
      lines.push(`${label}:`);
      value.forEach((v) => lines.push(`- ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`));
    } else if (typeof value === 'object') {
      lines.push(`${label}: ${Object.entries(value).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    } else {
      lines.push(`${label}: ${String(value)}`);
    }
  };
  add('Feature', meta.name || meta.feature_id);
  add('Feature ID', meta.feature_id);
  add('Status', meta.implementation_status);
  add('Description', meta.description);
  add('Target users', meta.target_users);
  add('Availability', meta.availability);
  add('Navigation path', meta.navigation_path);
  add('Capabilities', meta.capabilities);
  add('User inputs', meta.user_inputs);
  add('Outputs', meta.outputs);
  add('Related features', meta.related_features);
  add('Limitations', meta.limitations);
  return lines.length ? { title: 'Feature Profile', content: lines.join('\n') } : null;
}

function splitSentences(paragraph) {
  const text = String(paragraph || '').trim();
  if (!text) return [];
  const bySentence = text.split(/(?<=[.!?؟!])\s+/);
  if (bySentence.length > 1) return bySentence.map((s) => s.trim()).filter(Boolean);
  return [text];
}

function unitsFromText(text) {
  const paragraphs = String(text || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const units = [];
  for (const p of paragraphs) {
    if (estimateTokens(p) <= 250) {
      units.push(p);
    } else {
      const sentences = splitSentences(p);
      if (sentences.length > 1) units.push(...sentences);
      else units.push(p);
    }
  }
  return units;
}

function truncateToTokens(text, maxTokens) {
  const s = String(text || '');
  if (estimateTokens(s) <= maxTokens) return s;
  const words = s.split(/\s+/);
  let out = '';
  for (const w of words) {
    const next = out ? out + ' ' + w : w;
    if (estimateTokens(next) > maxTokens) break;
    out = next;
  }
  return out.trim();
}

function hardSplitUnit(unit, maxTokens) {
  const parts = [];
  let rest = String(unit || '').trim();
  while (rest && estimateTokens(rest) > maxTokens) {
    let cut = rest.length;
    let lo = 1;
    let hi = rest.length;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (estimateTokens(rest.slice(0, mid)) <= maxTokens) { cut = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    cut = Math.max(1, cut);
    const space = rest.lastIndexOf(' ', cut);
    if (space > cut * 0.6) cut = space;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts.filter(Boolean);
}

function splitText(text, opts = {}) {
  const target = Number(opts.targetTokens) || 500;
  const max = Number(opts.maxTokens) || 800;
  const overlap = Number(opts.overlapTokens) || 80;
  const units = [];
  for (const unit of unitsFromText(text)) {
    if (estimateTokens(unit) > max) units.push(...hardSplitUnit(unit, max));
    else units.push(unit);
  }
  if (!units.length) return [];
  const chunks = [];
  let current = [];
  let currentTokens = 0;
  const emit = () => {
    if (!current.length) return;
    chunks.push(current.join('\n\n').trim());
  };
  for (const unit of units) {
    const unitTokens = estimateTokens(unit);
    if (current.length && currentTokens + unitTokens > target) {
      emit();
      const tail = [];
      let tailTokens = 0;
      for (let i = current.length - 1; i >= 0 && tailTokens < overlap; i -= 1) {
        const t = estimateTokens(current[i]);
        if (tailTokens + t > overlap && tail.length) break;
        tail.unshift(current[i]);
        tailTokens += t;
      }
      current = tail;
      currentTokens = tailTokens;
    }
    if (currentTokens + unitTokens > max && current.length) {
      emit();
      current = [];
      currentTokens = 0;
    }
    current.push(unit);
    currentTokens += unitTokens;
  }
  emit();
  return chunks.filter(Boolean);
}

module.exports = {
  estimateTokens, normalizeSearchText, tokenizeSearch, stemToken, normalizeQuery, detectLanguage,
  looksLikeAppQuestion, sha256, sanitizeIndexText, extractFeatureMetadata,
  markdownSections, jsonSections, featureProfileSection, splitText,
  truncateToTokens, cleanWhitespace, PERSIAN_TEST,
};
