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

function grammarAnswer(text) {
  for (const topic of Object.values(grammar)) {
    const names = [topic.title.en, ...(topic.keywords?.en || [])].map(norm);
    if (names.some((name) => name && text.includes(name))) {
      const structure = (topic.structure || []).slice(0, 3)
        .map((s) => `• ${s.en}`).join('\n');
      const example = (topic.examples || [])[0];
      return `${topic.title.en} (${topic.title.fa})\n${structure}` +
        (example ? `\nExample: ${example.en || example}` : '') +
        '\nOpen the Grammar panel for the practice and the exam.';
    }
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
  const asksDefinition = dictionary.isDefinitionAsk(raw) || raw.includes('معنی');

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

function reply(message) {
  const raw = String(message == null ? '' : message).trim();
  const text = norm(raw);
  if (!text) return 'Ask me for a word, a sentence, or a grammar point.';
  const lang = dictionary.detectLang(raw);

  if (/^(hi|hello|hey|salam|سلام)\b/.test(text)) {
    return 'Hello. Ask me "meaning of trip", "how do I say سفر", or "simple present".';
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
    '"how do I say <Persian word>", or a grammar topic such as "simple present".';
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

module.exports = { reply };
