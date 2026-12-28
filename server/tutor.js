'use strict';

/* A small JavaScript tutor for the chat panel.
   It reads the same glossary, phrase banks and grammar topics the panels do,
   so the answer and the lesson cannot disagree. Behind the taught glossary it
   reads server/dictionary.js, the full 70,392-headword lexicon, so a learner
   can define a word, see its senses, forms, synonyms, opposites and examples
   even when the AI gateway is off. */

const fs = require('fs');
const path = require('path');
const config = require('./config');
const dictionary = require('./dictionary');

const read = (name) => JSON.parse(fs.readFileSync(path.join(config.ROOT, name), 'utf8'));
const norm = (text) => String(text || '').toLowerCase().replace(/[^a-z\u0600-\u06ff\s']/g, ' ').replace(/\s+/g, ' ').trim();

const glossary = read('glossary.json').domains;
const phrases = read('phrases.json').topics;
const grammar = read('grammar.json').topics;
let listening = { levels: [] };
try { listening = read('listening.json'); } catch (e) { listening = { levels: [] }; }
/* The examples file is large (about 2 MB). Read it once at start-up instead of
   parsing it on every chat request; if it is missing, the tutor still answers
   with a generic example sentence. */
let examplesDoc = null;
try { examplesDoc = read('vocab_examples.json'); } catch (e) { examplesDoc = {}; }

const enIndex = new Map();
const faIndex = new Map();
for (const [domainId, domain] of Object.entries(glossary)) {
  if (domainId === '_groups' || !domain.words) continue;
  for (const word of domain.words) {
    const [en, fa] = word;
    enIndex.set(norm(en), { en, fa, domain });
    faIndex.set(norm(fa), { en, fa, domain });
  }
}

function glossaryTarget(target) {
  const key = norm(target);
  if (!key) return null;
  return enIndex.get(key) || faIndex.get(key) || null;
}

function meaning(text) {
  const words = text.split(' ');
  for (let size = Math.min(3, words.length); size >= 1; size -= 1) {
    for (let start = 0; start + size <= words.length; start += 1) {
      const key = words.slice(start, start + size).join(' ');
      if (enIndex.has(key)) return enIndex.get(key);
    }
  }
  return null;
}

function persianMeaning(text) {
  const words = text.split(' ');
  for (let size = Math.min(3, words.length); size >= 1; size -= 1) {
    for (let start = 0; start + size <= words.length; start += 1) {
      const key = words.slice(start, start + size).join(' ');
      if (faIndex.has(key)) return faIndex.get(key);
    }
  }
  return null;
}

function groupName(found) {
  return found.domain && found.domain.list_label && found.domain.list_label.en
    ? found.domain.list_label.en : 'Vocabulary';
}

function glossaryReply(found, asked) {
  const askedFa = dictionary.detectLang(asked) === 'fa' &&
    norm(asked) === norm(found.fa);
  if (askedFa) {
    return `"${found.fa}" is "${found.en}".\nExample: ${exampleFor(found.en)}`;
  }
  return `${found.en} — ${found.fa}\nExample: ${exampleFor(found.en)}\n` +
    `It belongs to the "${groupName(found)}" word group.`;
}

function grammarTopicReply(topic) {
  const structure = (topic.structure || []).slice(0, 3)
    .map((s) => `• ${s.en}`).join('\n');
  const example = (topic.examples || [])[0];
  const sample = example ? String(example.en || example).replace(/\*\*/g, '') : '';
  return `${topic.title.en} (${topic.title.fa})\n${structure}` +
    (sample ? `\nExample: ${sample}` : '') +
    '\nOpen the Grammar panel for the practice and the exam.';
}

function grammarTopic(text) {
  const wanted = norm(text);
  if (!wanted) return null;
  let best = null;
  for (const topic of Object.values(grammar)) {
    if (!topic || !topic.title) continue;
    const names = [topic.title.en, ...(topic.keywords?.en || [])]
      .map(norm).filter(Boolean);
    if (names.some((name) => name === wanted)) return topic;
    for (const name of names) {
      if (name.length >= 4 && wanted.includes(name) &&
          (!best || name.length > best.len)) {
        best = { topic, len: name.length };
      }
    }
  }
  return best ? best.topic : null;
}

function grammarAnswer(text) {
  const topic = grammarTopic(text);
  return topic ? grammarTopicReply(topic) : null;
}

const TOPIC_STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'about', 'for', 'of', 'to', 'in', 'on',
  'at', 'with', 'me', 'my', 'please', 'tell', 'show', 'give', 'what', 'are',
  'is', 'some', 'some', 'learn', 'open', 'explain', 'more',
]);
const singular = (word) => {
  const w = String(word || '').toLowerCase();
  if (w.length > 3 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
};
const topicTokens = (text) => norm(text).split(' ')
  .filter((w) => w && w.length >= 2 && !TOPIC_STOP.has(w)).map(singular);
const cleanQuery = (raw, text) => text
  .replace(/^(?:please\s+)?(?:tell me about|show me|what about|explain|open)\s+/, '')
  .replace(/\s+please$/, '').trim();

const DOMAIN_ROUTES = {
  'idioms and sayings': ['idioms_b2', 'idioms_c2'],
  idioms: ['idioms_b2', 'idioms_c2'],
  sayings: ['idioms_b2', 'idioms_c2'],
  colors: ['colors'],
  animals: ['animals'],
  numbers: ['numbers'],
  'body parts': ['body'],
  body: ['body'],
  directions: ['directions_words'],
  clothes: ['clothing'],
  jobs: ['jobs'],
  house: ['house'],
  school: ['school'],
  shopping: ['shopping_clothes'],
  feelings: ['emotions'],
  health: ['body_health'],
  money: ['bank_money'],
  sport: ['sports'],
  sports: ['sports'],
};
const PHRASE_ROUTES = {
  slang: 'informal_slang',
  restaurant: 'restaurant',
  'how are you': 'greetings_intro',
  'thank you': 'compliments_thanks',
  'good night': 'greetings_intro',
  'days of the week': 'daily_routine',
};
const LISTEN_RE = /\blisten(?:ing)?\b[\s\S]*\b(a1|a2|b1|b2|c1|c2)\b|\b(a1|a2|b1|b2|c1|c2)\b[\s\S]*\blisten(?:ing)?\b/;
const TOPIC_LOOKUP_RE = /\b(?:meaning|mean|means|translate|define|definition|synonym|antonym|examples?|plural|past tense of|past participle|comparative of|superlative of|third person|gerund|pronunciation|pronounce|how do i say|how to say|in persian|in farsi|in english|word for)\b|\u0645\u0639\u0646\u06cc|\u062a\u0631\u062c\u0645\u0647|\u062a\u0644\u0641\u0638|\u06cc\u0639\u0646\u06cc|\u0686\u0637\u0648\u0631/;

function isTopicLookup(text) {
  return TOPIC_LOOKUP_RE.test(String(text || ''));
}

function domainReply(ids) {
  const sections = [];
  let total = 0;
  for (const id of ids || []) {
    const domain = glossary[id];
    if (!domain || !Array.isArray(domain.words) || !domain.words.length) continue;
    const title = (domain.list_label && domain.list_label.en) ||
      (domain.label && domain.label.en) || id;
    const fa = (domain.list_label && domain.list_label.fa) ||
      (domain.label && domain.label.fa) || '';
    const rows = domain.words.slice(0, 5)
      .map((word) => `• ${word[0]} — ${word[1]}`).join('\n');
    sections.push(`${title}${fa ? ` (${fa})` : ''}\n${rows}`);
    total += domain.words.length;
  }
  if (!sections.length) return null;
  return sections.join('\n\n') +
    `\n\nOpen the Vocabulary panel for all ${total} words.`;
}

function phraseReply(id) {
  const topic = phrases[id];
  if (!topic || !topic.title) return null;
  const title = topic.title.en || id;
  const fa = topic.title.fa || '';
  const pairs = (topic.phrases || []).slice(0, 3);
  const lines = [`${title}${fa ? ` (${fa})` : ''}`];
  pairs.forEach((phrase) => lines.push(`• ${phrase.en} — ${phrase.fa}`));
  lines.push(`Open the Everyday sentences panel for all ${(topic.phrases || []).length} phrases.`);
  return lines.join('\n');
}

function phrasesOverview() {
  const entries = Object.entries(phrases)
    .filter(([, topic]) => topic && topic.title && topic.title.en);
  const lines = [`There are ${entries.length} everyday phrase topics in the Everyday sentences panel.`];
  const picked = ['greetings_intro', 'daily_routine', 'travel', 'restaurant', 'small_talk'];
  const examples = [];
  picked.forEach((id) => {
    const topic = phrases[id];
    const phrase = topic && (topic.phrases || [])[0];
    if (phrase) examples.push(`• ${topic.title.en}: ${phrase.en} — ${phrase.fa}`);
  });
  if (examples.length) {
    lines.push('A few examples:');
    lines.push(...examples);
  }
  lines.push('Open the Everyday sentences panel to browse every topic.');
  return lines.join('\n');
}

function listeningReply(levelId) {
  const id = String(levelId || '').toUpperCase();
  const level = (listening.levels || [])
    .find((row) => String(row.id || '').toUpperCase() === id);
  if (!level) return null;
  const title = (level.title && level.title.en) || level.id;
  const fa = (level.title && level.title.fa) || '';
  const lines = [`${title}${fa ? ` (${fa})` : ''}`];
  const blurb = level.blurb && level.blurb.en;
  if (blurb) lines.push(blurb);
  (level.sentences || []).slice(0, 3).forEach((line) => {
    lines.push(`• ${line.en} — ${line.fa}`);
  });
  lines.push(`Open the Listening panel for all ${(level.sentences || []).length} lines.`);
  return lines.join('\n');
}

function phraseMatch(text) {
  const q = topicTokens(text);
  if (!q.length) return null;
  let best = null;
  for (const [id, topic] of Object.entries(phrases)) {
    if (!topic || !topic.title || !topic.title.en) continue;
    const hay = new Set(topicTokens([
      id.replace(/_/g, ' '), topic.title.en,
      ...(topic.keywords && topic.keywords.en ? topic.keywords.en : []),
    ].join(' ')));
    let hits = 0;
    q.forEach((token) => {
      if (hay.has(token)) hits += 1;
      else if (token.length >= 4 && [...hay].some((h) => h.length >= 4 && (h.includes(token) || token.includes(h)))) {
        hits += 0.5;
      }
    });
    if (!hits) continue;
    const exact = norm(topic.title.en) === text ||
      (topic.keywords && topic.keywords.en || []).some((k) => norm(k) === text) ||
      id.replace(/_/g, ' ') === text;
    const score = hits / q.length + (exact ? 2 : 0);
    if (!best || score > best.score) best = { id, score };
  }
  return best && best.score >= 0.5 ? best : null;
}

function domainMatch(text) {
  const q = topicTokens(text);
  if (!q.length || q.length > 4) return [];
  let best = null;
  for (const [id, domain] of Object.entries(glossary)) {
    if (id === '_groups' || !domain || !Array.isArray(domain.words) || !domain.words.length) continue;
    const hay = new Set(topicTokens([
      id.replace(/_/g, ' '),
      (domain.list_label && domain.list_label.en) || '',
      (domain.label && domain.label.en) || '',
      ...(domain.keywords && domain.keywords.en ? domain.keywords.en : []),
    ].join(' ')));
    let hits = 0;
    q.forEach((token) => {
      if (hay.has(token)) hits += 1;
      else if (token.length >= 4 && [...hay].some((h) => h.length >= 4 && (h.includes(token) || token.includes(h)))) {
        hits += 0.5;
      }
    });
    if (!hits) continue;
    const exact = norm((domain.list_label && domain.list_label.en) ||
      (domain.label && domain.label.en) || id.replace(/_/g, ' ')) === text ||
      norm((domain.label && domain.label.en) || '') === text;
    const score = hits / q.length + (exact ? 2 : 0);
    if (!best || score > best.score) best = { id, score };
  }
  return best && best.score >= 0.5 ? [best.id] : [];
}

function topicReply(raw, text) {
  if (isTopicLookup(text)) return null;
  const q = cleanQuery(raw, text);
  /* norm() drops digits, so the level (A1, B2…) is read from the raw text. */
  const listen = String(raw || '').toLowerCase().match(LISTEN_RE);
  if (listen) {
    const reply = listeningReply(listen[1] || listen[2]);
    if (reply) return reply;
  }
  const grammarRow = grammarTopic(q) || grammarTopic(text);
  if (grammarRow) return grammarTopicReply(grammarRow);
  if (q === 'phrases' || q === 'phrase' || q === 'sentence banks' || q === 'sentence bank') {
    return phrasesOverview();
  }
  if (DOMAIN_ROUTES[q]) {
    const reply = domainReply(DOMAIN_ROUTES[q]);
    if (reply) return reply;
  }
  if (PHRASE_ROUTES[q]) {
    const reply = phraseReply(PHRASE_ROUTES[q]);
    if (reply) return reply;
  }
  const phrase = phraseMatch(q);
  if (phrase) {
    const reply = phraseReply(phrase.id);
    if (reply) return reply;
  }
  const domains = domainMatch(q);
  if (domains.length) {
    const reply = domainReply(domains);
    if (reply) return reply;
  }
  return null;
}

/* A lookup question: definition, translation, or "how do I say X".
   The dictionary answers first for one English word in a definition ask; the
   taught glossary keeps every other lookup exactly as it was. */
function lookupReply(raw, text, lang) {
  const target = dictionary.extractLookupTarget(raw, lang);
  if (!target || dictionary.isLookupStopword(target)) return null;
  const targetFa = dictionary.detectLang(target) === 'fa';
  const single = !/\s/.test(target.trim());
  const asksDefinition = dictionary.isDefinitionAsk(raw) || raw.includes('معنی') ||
    /pronunc|pronounc|تلفظ/i.test(raw);

  if (asksDefinition && single && !targetFa) {
    const found = dictionary.find(target);
    if (found && (found.entry.s || []).length) {
      return dictionary.formatEntry(found.head, found.entry, target, lang);
    }
  }

  const taught = glossaryTarget(target);
  if (taught) return glossaryReply(taught, target);

  const found = dictionary.lookupReply(target, lang);
  if (found) return found;
  return null;
}

/* The offline fallback for the real-life role-plays. When the AI gateway is
   off or the phone has no network, the chat still opens the scene and keeps
   the conversation moving with the next line, so the learner can practise
   even without the tutor model. */
const ROLEPLAYS = {
  interview: {en: 'Job interview', fa: 'مصاحبهٔ شغلی',
    opener: 'Good morning. Thanks for coming in. Tell me a little about yourself.',
    script: ['Why do you want this job?', 'What is your biggest strength at work?',
      'Tell me about a problem you solved at work.', 'Where do you see yourself in three years?',
      'Do you have any questions for me?']},
  restaurant: {en: 'At a restaurant', fa: 'در رستوران',
    opener: 'Good evening. Welcome to our restaurant. Are you ready to order?',
    script: ['What would you like to drink?', 'How would you like your food cooked?',
      'Would you like anything else with that?', 'Can I get you anything for dessert?',
      'Here is your bill. How would you like to pay?']},
  travel: {en: 'Hotel check-in', fa: 'پذیرش هتل',
    opener: 'Good afternoon. Welcome to our hotel. Do you have a reservation?',
    script: ['How many nights will you stay?', 'May I see your passport, please?',
      'Would you like a room with a city view?', 'Breakfast is from seven to ten. Is that okay?',
      'Here is your key card. Enjoy your stay!']},
  shopping: {en: 'In a shop', fa: 'در فروشگاه',
    opener: 'Hello! Can I help you find something?',
    script: ['What size are you looking for?', 'What colour do you prefer?',
      'Would you like to try it on?', 'It looks good on you. How is the fit?',
      'Would you like to pay by card or cash?']},
  meeting: {en: 'Workplace meeting', fa: 'جلسهٔ کاری',
    opener: 'Thanks for joining the meeting. Could you give us a quick update on your work?',
    script: ['What is the next step for your team?', 'Do you need help with anything?',
      'What deadline should we write down?', 'Can you share that with the team by Friday?',
      'Thank you. Anything else before we finish?']},
  friends: {en: 'Making a new friend', fa: 'آشنایی با یک دوست تازه',
    opener: 'Hi! I am new in this building. What is your name?',
    script: ['Where are you from?', 'What do you do in your free time?',
      'Do you like living here?', 'What kind of music do you like?',
      'Nice to meet you. See you around!']},
};

function roleplayReply(learner, raw) {
  let id = learner && learner.roleplay ? String(learner.roleplay) : '';
  if (!ROLEPLAYS[id]) {
    const m = norm(raw).match(/^role\s*play\s+(\w+)/);
    id = m ? m[1] : '';
  }
  const scene = ROLEPLAYS[id];
  if (!scene) return null;
  const turn = Math.max(0, Math.min(99, Number(learner && learner.turn) || 0));
  if (turn <= 0) {
    return scene.opener + '\n\n' +
      'Answer in one or two English sentences. Ask for help in Persian if you need it.\n' +
      'به انگلیسی کوتاه جواب بده؛ اگر گیر کردی فارسی بپرس.';
  }
  const line = scene.script[(turn - 1) % scene.script.length];
  return line + '\n\n' +
    'Keep going in English. Say "stop role-play" to finish. / با انگلیسی ادامه بده؛ برای پایان «stop role-play» را بنویس.';
}

function reply(message, learner) {
  const raw = String(message == null ? '' : message).trim();
  const text = norm(raw);
  if (!text) return 'Ask me for a word, a sentence, or a grammar point.';
  const roleplay = roleplayReply(learner, raw);
  if (roleplay) return roleplay;
  const lang = dictionary.detectLang(raw);

  if (/^(hi|hello|hey|salam|سلام)\b/.test(text)) {
    return 'Hello. Ask me "meaning of trip", "how do I say سفر", or "present perfect".';
  }
  if (/^(help|what can you do|commands)\b/.test(text)) {
    return 'I can give a word\'s Persian meaning, define an English word, show its synonyms, ' +
      'opposites, forms and examples, find the English for a Persian word, ' +
      'explain a grammar topic, and share a practical phrase. Try "define apple".';
  }

  /* Dictionary-only asks: examples, all meanings, a word's forms, synonyms and
     opposites, and a word read in the learner's sentence. These run before
     the grammar matcher so "past tense of seek" is a lookup, not a lesson. */
  const lexReply = dictionary.handleLexicon(raw, lang);
  if (lexReply) return lexReply;

  const topicAnswer = topicReply(raw, text);
  if (topicAnswer) return topicAnswer;

  const lookup = lookupReply(raw, text, lang);
  if (lookup) return lookup;

  const grammarReply = /grammar|tense|rule|present|past|future|article|preposition|verb|noun|adjective/.test(text)
    ? grammarAnswer(text) : null;
  if (grammarReply) return grammarReply;

  if (/how (do|can) i say|how to say|translate|english for|معنی|چطور/.test(text)) {
    const found = persianMeaning(text);
    if (found) {
      return `"${found.fa}" is "${found.en}".\nExample: ${exampleFor(found.en)}`;
    }
  }

  const found = meaning(text);
  if (found) {
    return `${found.en} — ${found.fa}\nExample: ${exampleFor(found.en)}\n` +
      `It belongs to the "${groupName(found)}" word group.`;
  }

  for (const topic of Object.values(phrases)) {
    const title = norm(topic.title.en);
    if (title && text.includes(title)) {
      const line = (topic.phrases || [])[0];
      return line ? `${topic.title.en}: ${line.en}\n${line.fa}` :
        `${topic.title.en} is in the Phrases panel.`;
    }
  }

  /* A bare single word that is not in the taught glossary: let the full
     dictionary answer, including inflected forms and a close-word suggestion. */
  const bare = raw.replace(/^[\s.?!؟،,;:"'«»()[\]]+|[\s.?!؟،,;:"'«»()[\]]+$/g, '').trim();
  if (bare && !/\s/.test(bare) && /[A-Za-z]/.test(bare)) {
    const found = dictionary.lookupReply(bare, lang);
    if (found) return found;
  }

  return 'I do not have that one yet. Try a single word, "meaning of <word>", ' +
    '"how do I say <Persian word>", or a grammar topic such as "present perfect".';
}

function exampleFor(word) {
  try {
    const examples = examplesDoc || {};
    const page = examples[word] || examples[String(word).toLowerCase()];
    const first = Array.isArray(page) ? page[0] : page && (page.examples || [])[0];
    if (typeof first === 'string') return first;
    if (first && first.en) return first.en;
  } catch (e) { /* fall through to the generic line */ }
  return `Use "${word}" in a short sentence of your own.`;
}

module.exports = { reply, ROLEPLAYS };
