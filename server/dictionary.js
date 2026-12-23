'use strict';

/* The chat's local dictionary. It reads Fluentify's sharded lexicon
   (lexicon/*.json, 70,392 headwords) one shard at a time and keeps each shard
   in memory after the first read, so the chat does not load the whole 18 MB
   directory at start-up. The same lookup and reply rules also run in the page
   for the offline app (server/views/page.html, LocalTutor). */

const fs = require('fs');
const path = require('path');
const config = require('./config');

const LEXICON_DIR = path.join(config.ROOT, 'lexicon');
const FA_RE = /[\u0600-\u06FF]/;

const toPersianDigits = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
const fromPersianDigits = (s) => String(s || '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const detectLang = (text) => (FA_RE.test(String(text || '')) ? 'fa' : 'en');

function normalizeFa(text) {
  let t = fromPersianDigits(String(text || ''));
  t = t.replace(/\u200c/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک');
  t = t.replace(/[\u064b-\u0652\u0670]/g, '');
  return t.replace(/\s+/g, '').trim();
}

function normalizeEn(text) {
  return String(text || '').toLowerCase().replace(/[^\p{L}\p{N}_\s']/gu, '').trim();
}

const normalizeWord = (text) => normalizeEn(normalizeFa(text));

function isSubsequence(short, long) {
  let at = 0;
  for (const ch of short) {
    at = long.indexOf(ch, at);
    if (at === -1) return false;
    at += ch.length;
  }
  return true;
}

function editDistance(a, b) {
  if (a === b) return 0;
  if (a.length < b.length) [a, b] = [b, a];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current.push(Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      ));
    }
    previous = current;
  }
  return previous[b.length];
}

const LEX_POS_FA = {
  noun: 'اسم', verb: 'فعل', adjective: 'صفت', adverb: 'قید',
};

const LEX_FORM_LABEL = {
  past: 'past', past_participle: 'past participle', '3rd_present': '3rd person',
  gerund: '-ing form', plural: 'plural', comparative: 'comparative',
  superlative: 'superlative', non_3rd_present: 'present',
};

/* Fluentify teaches American English. A British word in a question also gets
   its American word on the answer; the definitions themselves come from the
   lexicon. */
const BRITISH_TO_AMERICAN = {
  petrol: 'gas', queue: 'line', lift: 'elevator',
  flat: 'apartment', biscuit: 'cookie', autumn: 'fall',
  fortnight: 'two weeks', chips: 'fries', crisps: 'chips',
  sweets: 'candy', rubbish: 'trash', timetable: 'schedule',
  holiday: 'vacation', film: 'movie', cinema: 'movie theater',
  jumper: 'sweater', nappy: 'diaper', pram: 'stroller',
  cooker: 'stove', tap: 'faucet', bin: 'trash can',
  wardrobe: 'closet', torch: 'flashlight', chemist: 'pharmacy',
  postcode: 'zip code', maths: 'math', lorry: 'truck',
  motorway: 'highway', pavement: 'sidewalk', trainers: 'sneakers',
  colour: 'color', favourite: 'favorite', centre: 'center',
  theatre: 'theater', organise: 'organize', realise: 'realize',
  travelling: 'traveling', cancelled: 'canceled', programme: 'program',
  practise: 'practice', licence: 'license', defence: 'defense',
};

const lexShardNames = (word) => {
  const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (w.length >= 3) return [w.slice(0, 3), w.slice(0, 2)];
  if (w.length === 2) return [w];
  if (w.length === 1) return [w + '_'];
  return [];
};

const DEFINITION_ASK_RE = /\b(?:define|definition of|meaning of|what does|what's the meaning|what is the meaning)\b/i;
const LEX_SYNONYMS_RE = /\b(?:synonyms?|similar words?|other words? for|another word for|words? like)\b/i;
const LEX_SYNONYMS_FA = ['مترادف', 'هم معنی', 'هم‌معنی', 'هممعنی'];
const LEX_ANTONYMS_RE = /\b(?:antonyms?|opposite of|opposite to|opposites|contrary of)\b/i;
const LEX_ANTONYMS_FA = ['متضاد', 'مخالف', 'برعکس'];
const LEX_FORMS_RE = /\b(?:forms? of|inflections? of|verb forms? of)\b/i;
const LEX_FORM_ASKS = [
  [/\bpast participle of\b/i, 'past_participle'],
  [/\bpast (?:simple|tense|form) of\b/i, 'past'],
  [/\b(?:plural|plural form) of\b/i, 'plural'],
  [/\b(?:ing form|-ing form|gerund) of\b/i, 'gerund'],
  [/\bcomparative of\b/i, 'comparative'],
  [/\bsuperlative of\b/i, 'superlative'],
  [/\bthird person(?: singular)?(?: form)? of\b/i, '3rd_present'],
];
const LEX_CONTEXT_RE = /\b(?:in|inside|within)\s+(?:the\s+|a\s+|an\s+)?(.{2,50})$/i;
const LEX_ALL_RE = /\b(?:all|every|each)\s+(?:the\s+|its\s+|of\s+the\s+)?(?:meanings?|senses?|uses?)\b/i;
const LEX_ALL_FA = /(?:همه|تمام|کل)\s*[ی\u0654\u200c]*\s*(?:معنی|معانی|معنی\u200cها|کاربرد)/;
const LEX_ALL_PATTERNS = [
  /(?:all|every|each)\s+(?:the\s+)?(?:meanings?|senses?)\s+(?:of|for)\s+(.+)/i,
  /(?:meanings?|senses?)\s+of\s+(.+?)\s+(?:all|every|together)/i,
  /(.+?)\s+(?:has|have)\s+(?:many|several|multiple)\s+meanings/i,
  /(?:همه|تمام|کل)\s*[ی\u0654\u200c]*\s*(?:معنی|معانی|معنی\u200cها)(?:ی|های|ه)?\s*(.+)/,
  /([A-Za-z][A-Za-z'\- ]{0,40}?)\s*(?:همه\s*)?(?:معنی|معانی)(?:ها|های|ش|یش|ی)?/,
];
const LEX_SYN_PATTERNS = [
  /synonyms? (?:of|for)\s+(.+)/i,
  /(?:similar|other) words? (?:for|to)\s+(.+)/i,
  /another word for\s+(.+)/i,
  /words? like\s+(.+)/i,
  /(?:مترادف|هم‌?معنی)\s*(?:های|ها|ی|کلمه|واژه)?\s*(.+)/,
];
const LEX_ANT_PATTERNS = [
  /antonyms? (?:of|for)\s+(.+)/i,
  /(?:opposites?|contrary) (?:of|to)\s+(.+)/i,
  /(?:متضاد|مخالف|برعکس)\s*(?:های|ها|ی|کلمه|واژه)?\s*(.+)/,
];
const LEX_FORM_PATTERNS = {
  past: [/past (?:simple|tense|form) of\s+(.+)/i, /(?:ماضی|گذشته)\s*(.+)/],
  past_participle: [/past participle of\s+(.+)/i, /اسم مفعول\s*(.+)/],
  plural: [/plural of\s+(.+)/i, /جمع\s*(.+)/],
  gerund: [/(?:ing form|-ing form|gerund) of\s+(.+)/i],
  comparative: [/comparative of\s+(.+)/i],
  superlative: [/superlative of\s+(.+)/i],
  '3rd_present': [/third person(?: singular)?(?: form)? of\s+(.+)/i],
};
const LEX_EXAMPLE_PATTERNS = [
  /examples? (?:with|of|for|using)\s+(.+)/i,
  /sentences? (?:with|using)\s+(.+)/i,
  /(?:use|using) (.+?) in (?:a|the|one) sentence/i,
  /چند مثال با\s+(.+)/,
  /مثال(?:ی|های)? با\s+(.+)/,
];
const LEX_TARGET_TRIM = /\s*(?:رو\s*)?(?:بگو|بگویید|بگین|بگید|چیه|چیست|چی|هست|را|کلمه|واژه|یعنی|چه)\s*$/u;

const LEX_STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'of', 'to',
  'for', 'with', 'from', 'by', 'as', 'is', 'are', 'was', 'were', 'be',
  'been', 'being', 'it', 'its', 'this', 'that', 'these', 'those', 'i',
  'you', 'he', 'she', 'we', 'they', 'my', 'your', 'his', 'her', 'our',
  'their', 'me', 'him', 'them', 'do', 'does', 'did', 'what', 'which',
  'mean', 'means', 'meaning', 'word', 'sentence', 'use', 'used', 'using',
  'say', 'said', 'tell', 'explain', 'please', 'can', 'could', 'would',
  'should', 'how', 'when', 'where', 'why', 'there', 'here', 'not',
]);

const LOOKUP_ASK_RE = /\b(?:translate|define|definition of|meaning of|what does|means)\b/i;
const LOOKUP_ASK_FA = ['معنی', 'ترجمه', 'به انگلیسی'];
const SWITCH_ASK_RE = /^\s*(?:please\s+)?(?:speak|reply|answer|respond|write|talk|continue)\b[^.!?]*?\bin\s+(?:english|persian|farsi)\b|^\s*(?:english|persian|farsi)\s+please\b/i;

const EN_LOOKUP_PATTERNS = [
  /explain (?:the )?(?:word |meaning of )?(.+)/i,
  /\b(?:pronunciation|pronounce|how to pronounce)\s+(?:of\s+)?(.+)/i,
  /what is the (?:english|persian|farsi) (?:word|translation) for\s+(.+)/i,
  /how do (?:i|you) say\s+(.+?)\s+in\s+(?:english|persian|farsi)/i,
  /how (?:do|can) i say\s+(.+)/i,
  /how to say\s+(.+)/i,
  /what does\s+(.+?)\s+means?\b/i,
  /meaning of\s+(.+)/i,
  /define\s+(.+)/i,
  /translate\s+(.+?)(?:\s+(?:to|in)\s+(?:english|persian|farsi))?$/i,
  /what(?:'s| is| are)\s+(.+?)\s+in\s+(english|persian|farsi)\s*[?.!]*$/i,
  /(.+?)\s+in\s+(english|persian|farsi)\s*[?.!]*$/i,
];
const FA_LOOKUP_PATTERNS = [
  /تلفظ\s+(.+)/,
  /معنی\s+(.+?)\s*(?:چیه|چیست|هست)/,
  /معنی\s+(.+)/,
  /(.+?)\s*یعنی\s*چه/,
  /(?:چطوری|چطور|چجوری)\s+(.+?)\s*بگم/,
  /(.+?)\s*رو\s*(?:بگو|بگویم|بگید|بگین)\s*[؟?.!]*$/,
  /ترجمه\s+(.+)/,
  /کلمه\s+(.+?)\s*(?:چیه|چیست)/,
  /(.+?)\s+به\s+(?:انگلیسی|فارسی)/,
  /به\s+(?:انگلیسی|فارسی)\s+(.+)/,
  /(.+?)\s*(?:چیه|چیست)$/,
];
const LOOKUP_STOPWORDS = new Set([
  'it', 'this', 'that', 'is', 'are', 'mean', 'means', 'the', 'a', 'an',
  'what', 'which', 'word', 'translate', 'define',
  'این', 'اون', 'است', 'چیه', 'چیست', 'کلمه', 'معنی',
  'اسمت', 'نامت', 'اسم', 'تو', 'شما', 'من', 'خودت',
  'بگو', 'بگویم', 'بگم', 'بگید', 'بگین', 'بگویید',
]);

/* ---------------------------------------------------------- shard access */

const shardCache = new Map();
function shard(name) {
  if (shardCache.has(name)) return shardCache.get(name);
  let data = null;
  try {
    data = JSON.parse(fs.readFileSync(path.join(LEXICON_DIR, `${name}.json`), 'utf8'));
  } catch (e) {
    data = null;
  }
  shardCache.set(name, data);
  return data;
}

/* Read the shards one message can need. Optional on the server; the page
   calls the same rule before a local reply so its fetch can wait for them. */
function prefetch(text) {
  const words = String(text || '').match(/[A-Za-z][A-Za-z'’-]*/g) || [];
  for (const word of words) {
    for (const name of lexShardNames(word)) shard(name);
  }
}

let formsCache = null;
function formBase(key) {
  if (formsCache === null) {
    try {
      formsCache = JSON.parse(fs.readFileSync(path.join(LEXICON_DIR, '_forms.json'), 'utf8')).f || {};
    } catch (e) {
      formsCache = {};
    }
  }
  return formsCache[key] || '';
}

function find(word) {
  const key = normalizeWord(word);
  if (!key || !/^[a-z][a-z' -]*$/.test(key)) return null;
  for (const name of lexShardNames(key)) {
    const data = shard(name);
    if (data && data.w && Object.prototype.hasOwnProperty.call(data.w, key)) {
      return { head: key, entry: data.w[key] };
    }
  }
  for (const name of lexShardNames(key)) {
    const data = shard(name);
    if (!data || !data.f) continue;
    const base = data.f[key];
    if (base && data.w && Object.prototype.hasOwnProperty.call(data.w, base)) {
      return { head: base, entry: data.w[base] };
    }
  }
  /* Irregular forms such as went -> go live in the headword's shard, not the
     form's shard; the small cross-shard map sends them to the right place. */
  const irregular = formBase(key);
  if (irregular) {
    for (const name of lexShardNames(irregular)) {
      const data = shard(name);
      if (data && data.w && Object.prototype.hasOwnProperty.call(data.w, irregular)) {
        return { head: irregular, entry: data.w[irregular] };
      }
    }
  }
  return null;
}

function near(word, limit = 3) {
  const key = normalizeWord(word);
  if (key.length < 3) return [];
  const maxDist = key.length <= 5 ? 1 : 2;
  const found = [];
  for (const name of lexShardNames(key)) {
    const data = shard(name);
    if (!data || !data.w) continue;
    for (const candidate of Object.keys(data.w)) {
      if (Math.abs(candidate.length - key.length) > maxDist) continue;
      const dist = editDistance(key, candidate);
      if (!dist || dist > maxDist) continue;
      let shared = 0;
      while (shared < key.length && shared < candidate.length &&
             key[shared] === candidate[shared]) shared += 1;
      found.push([dist, isSubsequence(key, candidate) ? 0 : 1, -shared, candidate]);
    }
  }
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] ||
    (a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0));
  const out = [];
  for (const row of found) {
    if (!out.includes(row[3])) out.push(row[3]);
    if (out.length === limit) break;
  }
  return out;
}

let faCache = null;
function persian(word) {
  if (faCache === null) {
    try {
      faCache = JSON.parse(fs.readFileSync(path.join(LEXICON_DIR, '_fa.json'), 'utf8')).p || {};
    } catch (e) {
      faCache = {};
    }
  }
  const key = normalizeFa(word);
  return faCache[key] || [];
}

/* --------------------------------------------------------- reply text */

function lexPosText(entry, lang) {
  const pos = entry.p || [];
  if (!pos.length) return '';
  return lang === 'fa'
    ? pos.map((p) => LEX_POS_FA[p] || p).join('، ')
    : pos.join(', ');
}

function lexIpa(entry) {
  const ipa = entry.i || {};
  const us = ipa.us;
  const uk = ipa.uk;
  if (us && uk && us !== uk) return ` /${us}/ (US) · /${uk}/ (UK)`;
  if (us || uk) return ` /${us || uk}/`;
  return '';
}

function lexSenseScore(sense, tokens) {
  const hay = [sense[1] || '', sense[3] || '', sense[2] || ''].join(' ');
  const words = hay.toLowerCase().match(/[a-z']{2,}/g) || [];
  let score = 0;
  for (const word of new Set(words)) if (tokens.has(word)) score += 1;
  return score;
}

function formatEntry(head, entry, asked, lang, context = null, contextText = '') {
  const senses = entry.s || [];
  let best = null;
  if (context && context.size) {
    const scored = senses.map((s, i) => [lexSenseScore(s, context), i])
      .sort((a, b) => (a[0] !== b[0] ? b[0] - a[0] : a[1] - b[1]));
    if (scored.length && scored[0][0] > 0) best = scored[0][1];
  }

  const askedNorm = normalizeWord(asked);
  const askedFa = FA_RE.test(String(asked || ''));
  const headOnly = askedNorm === head || askedFa;
  const label = headOnly ? `**${head}**` : `**${asked}** → **${head}**`;
  let line = `📖 ${label}${lexIpa(entry)}`;
  const posEn = lexPosText(entry, 'en');
  if (posEn) line += ` — ${posEn}`;
  if (senses.length > 1) line += ` · ${senses.length} meanings`;
  const lines = [line];

  const american = BRITISH_TO_AMERICAN[askedNorm] || BRITISH_TO_AMERICAN[String(head).toLowerCase()];
  if (american) {
    lines.push(`   ↲ American English: **${american}**` +
      (askedFa ? ' (British English)' : ''));
  }

  const faBits = [];
  if (askedFa && askedNorm !== head) faBits.push(asked);
  const posFa = lexPosText(entry, 'fa');
  if (posFa && lang === 'fa') faBits.push(posFa);
  if (senses.length > 1 && lang === 'fa') faBits.push(`${toPersianDigits(senses.length)} معنی`);
  if (faBits.length) lines.push(`   ↲ ${faBits.join(' · ')}`);

  const shownCount = Math.min(senses.length,
    Math.max(3, (best === null ? 0 : best) + 1));
  for (let i = 0; i < shownCount; i += 1) {
    const shown = i + 1;
    const sense = senses[i] || [];
    const definition = sense[1] || '';
    const meaning = sense[2] || '';
    const example = sense[3] || '';
    const mark = best !== null && i === best ? ' ★' : '';
    const num = lang === 'fa' ? toPersianDigits(shown) : String(shown);
    if (meaning && definition) {
      lines.push(`   ${num}. ${meaning}${mark}`);
      lines.push(`      ${definition}`);
    } else {
      lines.push(`   ${meaning ? num : shown}. ${meaning || definition}${mark}`);
    }
    if (example) lines.push(`      ▸ ${example}`);
  }
  if (context && best !== null) {
    const num = lang === 'fa' ? toPersianDigits(best + 1) : String(best + 1);
    lines.push(lang === 'fa'
      ? `   ↲ در جمله تو، معنی ${num} مناسب‌تر است.`
      : `   ↲ In your sentence, sense ${num} fits best.`);
  } else if (context) {
    const said = String(contextText || '').replace(/^[ .?!؟،]+|[ .?!؟،]+$/g, '');
    lines.push(lang === 'fa'
      ? `   ↲ برای «${said}» معنی‌ای ثبت نکرده‌ام — این‌ها معنی‌های موجودند.`
      : `   ↲ I have no sense recorded for “${said}” — these are the meanings I have.`);
  }
  return lines.join('\n');
}

function formatAll(head, entry, asked, lang) {
  const senses = entry.s || [];
  const askedNorm = normalizeWord(asked);
  const askedFa = FA_RE.test(String(asked || ''));
  const headOnly = askedNorm === head || askedFa;
  const label = headOnly ? `**${head}**` : `**${asked}** → **${head}**`;
  if (!senses.length) {
    return lang === 'fa'
      ? `📖 ${label} — معنی‌ای برای این واژه ثبت نشده است.`
      : `📖 ${label} — no meanings are recorded for this word.`;
  }
  const lead = lang === 'fa' ? `${toPersianDigits(senses.length)} معنی`
    : `${senses.length} meaning${senses.length > 1 ? 's' : ''}`;
  const lines = [`📖 ${label}${lexIpa(entry)} — ${lead}`];
  const posLine = lexPosText(entry, lang === 'fa' ? 'fa' : 'en');
  if (posLine) lines.push(`   ${posLine}`);
  let current = null;
  senses.forEach((raw, idx) => {
    const i = idx + 1;
    const sense = raw || [];
    const pos = sense[0] || '';
    const definition = sense[1] || '';
    const meaning = sense[2] || '';
    const example = sense[3] || '';
    if (pos !== current) {
      current = pos;
      lines.push('');
      lines.push(lang === 'fa' ? `  ▸ ${LEX_POS_FA[pos] || pos}` : `  ▸ ${pos}`);
    }
    const num = lang === 'fa' ? toPersianDigits(i) : String(i);
    if (meaning && definition) {
      lines.push(`   ${num}. ${meaning}`);
      lines.push(`      ${definition}`);
    } else {
      lines.push(`   ${i}. ${meaning || definition}`);
      if (!meaning) {
        lines.push(lang === 'fa' ? '      (معنی فارسی ثبت نشده)'
          : '      (no Persian gloss recorded)');
      }
    }
    if (example) lines.push(`      ▸ ${example}`);
  });
  return lines.join('\n');
}

function formatRelations(head, entry, lang, kind) {
  const groups = entry[kind] || {};
  const syn = kind === 'y';
  const title = lang === 'fa'
    ? `${syn ? '🔗 مترادف‌های' : '⚖️ متضادهای'} **${head}**`
    : `${syn ? '🔗 synonyms of' : '⚖️ opposites of'} **${head}**`;
  if (!Object.keys(groups).length) {
    const empty = lang === 'fa'
      ? '   ↲ در واژه‌نامه ثبت نشده است.'
      : '   ↲ none are recorded in my dictionary.';
    return `${title}\n${empty}`;
  }
  const lines = [title];
  for (const pos of Object.keys(groups)) {
    const words = groups[pos] || [];
    if (!words.length) continue;
    const label = lang === 'fa' ? (LEX_POS_FA[pos] || pos) : pos;
    lines.push(`   • (${label}) ${words.slice(0, 8).join(' · ')}`);
  }
  return lines.join('\n');
}

function formatExamples(head, entry, lang) {
  const examples = (entry.s || []).map((s) => s[3] || '').filter(Boolean);
  if (!examples.length) {
    return lang === 'fa'
      ? `🔎 برای **${head}** جمله‌ای ثبت نشده.`
      : `🔎 My dictionary records no example sentence for **${head}**.`;
  }
  const lines = [lang === 'fa'
    ? `📖 **${head}** — مثال‌ها`
    : `📖 **${head}** — examples`];
  for (const example of examples.slice(0, 2)) lines.push(`   ▸ ${example}`);
  return lines.join('\n');
}

function formatForms(head, entry, lang, only = null) {
  const forms = entry.f || [];
  if (only) {
    const hits = forms.filter((f) => f[1] === only).map((f) => f[0]);
    const label = LEX_FORM_LABEL[only] || only;
    if (hits.length) {
      return lang === 'fa'
        ? `🔤 **${head}** — ${label}: ${hits.join('، ')}`
        : `🔤 ${label} of **${head}** → ${hits.join(', ')}`;
    }
    return lang === 'fa'
      ? `🔤 برای **${head}** شکل «${label}» ثبت نشده.`
      : `🔤 My dictionary records no ${label} for **${head}**.`;
  }
  if (!forms.length) {
    return lang === 'fa'
      ? `🔤 برای **${head}** شکلی ثبت نشده.`
      : `🔤 My dictionary records no inflected forms for **${head}**.`;
  }
  const lines = [lang === 'fa'
    ? `🔤 صورت‌های **${head}**`
    : `🔤 forms of **${head}**`];
  for (const [name, ftype] of forms.slice(0, 8)) {
    const label = LEX_FORM_LABEL[ftype] || ftype || 'form';
    lines.push(`   • ${label}: ${name}`);
  }
  return lines.join('\n');
}

/* ----------------------------------------------------------- ask parsing */

function firstMatch(text, patterns) {
  for (const pattern of patterns) {
    const match = String(text).match(pattern);
    if (match && match[1]) return match[1];
  }
  return null;
}

function extractLookupTarget(text, lang) {
  const patterns = lang === 'fa'
    ? FA_LOOKUP_PATTERNS.concat(EN_LOOKUP_PATTERNS)
    : EN_LOOKUP_PATTERNS.concat(FA_LOOKUP_PATTERNS);
  for (const pattern of patterns) {
    const match = String(text).match(pattern);
    if (!match) continue;
    const target = String(match[1] || '')
      .replace(/^[\s.?!؟،,;:"'«»()[\]]+|[\s.?!؟،,;:"'«»()[\]]+$/g, '').trim();
    if (target) return target;
  }
  return null;
}

function lexTarget(text, patterns) {
  for (const pattern of patterns) {
    const match = String(text).match(pattern);
    if (!match) continue;
    let target = String(match[1] || '')
      .replace(/^[ .?!؟،,;:"'«»()[\]]+|[ .?!؟،,;:"'«»()[\]]+$/g, '');
    for (let i = 0; i < 3; i += 1) {
      const trimmed = target.replace(LEX_TARGET_TRIM, '').trim();
      if (trimmed === target) break;
      target = trimmed;
    }
    if (target) return target;
  }
  return null;
}

function lexResolve(target) {
  if (!target) return null;
  const candidates = [target].concat(String(target).trim().split(/\s+/).reverse());
  for (const candidate of candidates) {
    const found = find(candidate);
    if (found) return { asked: candidate, head: found.head, entry: found.entry };
  }
  return null;
}

function isDefinitionAsk(text) {
  return DEFINITION_ASK_RE.test(String(text || ''));
}

function isLookupAsk(text) {
  const raw = String(text || '');
  return LOOKUP_ASK_RE.test(raw.toLowerCase()) || LOOKUP_ASK_FA.some((w) => raw.includes(w));
}

/* One word's answer: the dictionary entry, a Persian reverse lookup, or a
   close headword for a typo. Returns null when the dictionary has nothing. */
function lookupReply(word, lang) {
  const found = find(word);
  if (found) return formatEntry(found.head, found.entry, word, lang);
  if (detectLang(word) === 'fa') {
    const heads = persian(word);
    if (heads.length) {
      const hit = find(heads[0]);
      if (hit) return formatEntry(hit.head, hit.entry, word, lang);
    }
  }
  const close = near(word);
  if (close.length) {
    const hit = find(close[0]);
    if (hit) {
      const lead = lang === 'fa'
        ? `🤔 «${word}» را ندارم — منظورت **${hit.head}** بود؟`
        : `🤔 I don't have "${word}" — did you mean **${hit.head}**?`;
      return `${lead}\n${formatEntry(hit.head, hit.entry, hit.head, lang)}`;
    }
  }
  return null;
}

/* The asks that belong only to the dictionary: examples, the whole entry,
   forms, synonyms/opposites, and a word read in the learner's sentence.
   Returns null when the message is not one of them. */
function handleLexicon(text, lang) {
  const raw = String(text || '');

  let target = lexTarget(raw, LEX_EXAMPLE_PATTERNS);
  if (target) {
    const resolved = lexResolve(target);
    if (resolved) return formatExamples(resolved.head, resolved.entry, lang);
  }

  if (LEX_ALL_RE.test(raw) || LEX_ALL_FA.test(raw)) {
    target = lexTarget(raw, LEX_ALL_PATTERNS);
    const resolved = lexResolve(target);
    if (resolved) return formatAll(resolved.head, resolved.entry, target, lang);
  }

  for (const [pattern, formType] of LEX_FORM_ASKS) {
    if (!pattern.test(raw)) continue;
    target = lexTarget(raw, LEX_FORM_PATTERNS[formType] || []);
    const resolved = lexResolve(target);
    if (!resolved) continue;
    return formatForms(resolved.head, resolved.entry, lang, formType);
  }

  if (LEX_FORMS_RE.test(raw) || raw.includes('صورت‌های')) {
    target = lexTarget(raw, [/forms? of\s+(.+)/i, /inflections? of\s+(.+)/i]);
    const resolved = lexResolve(target);
    if (resolved) return formatForms(resolved.head, resolved.entry, lang);
  }

  for (const [patterns, kind, marker, markerFa] of [
    [LEX_SYN_PATTERNS, 'y', LEX_SYNONYMS_RE, LEX_SYNONYMS_FA],
    [LEX_ANT_PATTERNS, 'a', LEX_ANTONYMS_RE, LEX_ANTONYMS_FA],
  ]) {
    const askedNow = marker.test(raw) || markerFa.some((w) => raw.includes(w));
    if (!askedNow) continue;
    target = lexTarget(raw, patterns);
    const resolved = lexResolve(target);
    if (resolved) return formatRelations(resolved.head, resolved.entry, lang, kind);
  }

  if (isLookupAsk(raw)) {
    const context = raw.match(LEX_CONTEXT_RE);
    target = extractLookupTarget(raw, lang);
    if (context && target && target.split(/\s+/).length === 1) {
      const found = find(target);
      if (found && (found.entry.s || []).length > 1) {
        const tokens = new Set(((context[1] || '').toLowerCase()
          .match(/[a-z']{2,}/g) || [])
          .filter((w) => !LEX_STOP.has(w) && w !== normalizeWord(target)));
        if (tokens.size) {
          return formatEntry(found.head, found.entry, target, lang, tokens, context[1]);
        }
      }
    }
  }
  return null;
}

module.exports = {
  detectLang, normalizeFa, normalizeEn, normalizeWord,
  lexShardNames, prefetch, find, near, persian,
  formatEntry, formatAll, formatRelations, formatExamples, formatForms,
  extractLookupTarget, isDefinitionAsk, isLookupAsk, lookupReply, handleLexicon,
  isLookupStopword: (word) => LOOKUP_STOPWORDS.has(normalizeWord(word)),
  toPersianDigits,
};
