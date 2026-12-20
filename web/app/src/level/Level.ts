/* ---- the level check -----------------------------------------------------
 * The one-time placement paper (#lvlpanel / #lvlbody): the engine that
 * grades it, the adaptive A1 to C1 route, the rubric for writing, and the
 * report it ends on. The markup, ids, classes, storage keys and result shape
 * are the page's own, kept word for word so a stored sitting still loads.
 *
 * Everything outside the panel arrives through the ports: the bank reader,
 * the speech engine, the story shelf, the mastery day key, the device key,
 * the path sync, the panel switcher, the certificate sheet, the account
 * name, and the error log the misses are written into.
 */

import type {
  AiRecord,
  LevelAnswer,
  LevelAttempt,
  LevelBank,
  LevelItem,
  LevelPorts,
  LevelResult,
  SkillResult,
  Pair,
  WritingMark,
  WritingResult,
} from './types';

export interface LevelApi {
  mount(): Promise<void>;
  paintBadge(): void;
  compute(bank: LevelBank, attempt: LevelAttempt): LevelResult;
  blankAttempt(): LevelAttempt;
  paper(bank: LevelBank): string[];
  partIds(bank: LevelBank, n: number, attempt: LevelAttempt): string[];
  partCount(bank: LevelBank, attempt: LevelAttempt): number;
  partBand(bank: LevelBank, n: number, attempt: LevelAttempt): string | null;
  bandIds(bank: LevelBank, band: string): string[];
  sittingIds(bank: LevelBank, attempt: LevelAttempt): string[];
  route(bank: LevelBank, attempt: LevelAttempt): string[];
  writingIds(bank: LevelBank): string[];
  markWriting(bank: LevelBank, item: LevelItem, text: string): WritingMark;
  writingResult(bank: LevelBank, attempt: LevelAttempt): WritingResult;
  levelFromCorrect(right: number, total: number, cutoffs: number[]): string | null;
  isCorrect(item: LevelItem, value: LevelAnswer | undefined): boolean;
  normalize(value: string | number | null | undefined): string;
  startCheck(): boolean;
  reset(): void;
}

interface SkillResultLike {
  band: string | null;
  bands: {band: string; total: number; right: number}[];
  right: number;
  total: number;
  asked: number;
  share: number;
  scored?: string;
  se: number;
  confidence: string;
  margin: number;
}

export function createLevel(ports: LevelPorts): LevelApi {
  const body = (): HTMLElement => document.getElementById('lvlbody') as HTMLElement;
  const bank = (): LevelBank => doc as LevelBank;
  const KEY = {
    result: 'fluentify.level.v2.result',
    history: 'fluentify.level.v2.history',
    attempt: 'fluentify.level.v2.attempt',
    items: 'fluentify.level.items',
  };
  const AI_KEY = 'fluentify.level.ai';
  const AI_PENDING_KEY = 'fluentify.level.ai.pending';
  const AI_ERROR_KEY = 'fluentify.level.ai.error';
  const AI_START_ERROR = 'The AI review could not start. Your local result and study plan are still valid.';
  const BANDS = ['A1', 'A2', 'B1', 'B2', 'C1'];
  /* Below the first tested band is a level of its own, not an absence. The
     paper cannot measure under A1 - its first part is A1 - so a finished paper
     that stays under the A1 cutoff is reported as Pre-A1, and the learning path
     opens on Pre-A1's own card rather than on A1. */
  const PRE = 'Pre-A1';
  const LETTERS = ['A', 'B', 'C', 'D'];

  let doc: LevelBank | null = null;
  let pending: Promise<LevelBank> | null = null;
  let state: LevelAttempt | null = null;
  let view: 'intro' | 'test' | 'writing' | 'practice' | 'result' = 'intro';
  let warned = false;
  let ticker: ReturnType<typeof setInterval> | null = null;
  let tickLeft = 0;
  /* Home's "Take the level check" is asking for the paper, not for the section
     cover. The flag survives the question bank's load and is consumed by mount. */
  let autoStart = false;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let healed = false;
  let aiPollTimer: ReturnType<typeof setTimeout> | null = null;
  let aiPollId = '';

  const esc = (s: string | number | null | undefined): string => String(s == null ? '' : s).replace(/[&<>"]/g,
    (c) => (({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'} as Record<string, string>)[c] || c));

  const read = <T>(k: string, d: T): T => {
    try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; }
    catch { return d; }
  };
  const write = (k: string, v: unknown): void => {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ }
  };
  /* Results saved before the adaptive route carry only band, share and asked
     per skill, with no right or total counts. Fill in the counts so the report
     never prints undefined; the stored copy is left unchanged. */
  function normalizeResult(raw: LevelResult | null): LevelResult | null {
    if (!raw || typeof raw !== 'object') return null;
    const hasCurrent = Number.isFinite(Number(raw.total)) && Number.isFinite(Number(raw.questions));
    if (hasCurrent && !raw.legacy) return raw;
    const rawSkills = raw.skills && typeof raw.skills === 'object' ? raw.skills : {};
    const skills: Record<string, SkillResult> = {};
    let objRight = 0;
    let objTotal = 0;
    Object.keys(rawSkills).forEach((id) => {
      const src = rawSkills[id];
      if (!src || !src.band) return;
      const shareNum = Number.isFinite(Number(src.share)) ? Number(src.share) : 0;
      const askedNum = Number(src.asked);
      const totalNum = Number(src.total);
      const hasAsked = Number.isFinite(askedNum) && askedNum > 0;
      const hasTotal = Number.isFinite(totalNum) && totalNum > 0;
      const base = hasTotal ? totalNum : hasAsked ? askedNum : 0;
      const right = Number.isFinite(Number(src.right))
        ? Number(src.right) : Math.round((shareNum / 100) * base);
      const total = base;
      const asked = hasAsked ? askedNum : base;
      const conf = ['high', 'medium', 'low'].includes(String(src.confidence))
        ? String(src.confidence) : '';
      const isWriting = id === 'writing';
      if (!isWriting) { objRight += right; objTotal += total; }
      skills[id] = Object.assign({}, src, {
        band: src.band,
        bands: Array.isArray(src.bands) ? src.bands : [],
        right: right,
        total: total,
        asked: asked,
        share: shareNum,
        scored: src.scored || (isWriting ? 'rubric' : undefined),
        se: Number.isFinite(Number(src.se)) ? Number(src.se) : 0,
        confidence: conf,
        margin: Number.isFinite(Number(src.margin)) ? Number(src.margin) : 0,
      }) as SkillResult;
    });
    const share = objTotal ? Math.round((objRight / objTotal) * 100) : 0;
    return Object.assign({}, raw, {
      skills: skills,
      right: objRight,
      total: objTotal,
      asked: objTotal,
      earned: objRight,
      outOf: objTotal,
      share: share,
      questions: objTotal,
      paper: objTotal,
      route: raw.route || '',
      stoppedEarly: false,
      completion: raw.completion || 'complete',
      se: 0,
      confidence: raw.confidence || '',
      margin: 0,
      legacy: true,
    }) as LevelResult;
  }
  const readResult = (): LevelResult | null =>
    normalizeResult(read<LevelResult | null>(KEY.result, null));
  const faLine = (text: string, cls?: string): string =>
    `<p class="lv-fa${cls ? ' ' + cls : ''}" dir="rtl" lang="fa">${esc(text)}</p>`;

  const isPre = (band: string | null | undefined): boolean => !band || band === PRE || band === 'PRE';
  const bandLabel = (band: string | null | undefined): string => (isPre(band) ? PRE : (band as string));
  const bandIndex = (band: string | null | undefined): number => (isPre(band) ? -1 : BANDS.indexOf(band as string));
  const bandKey = (band: string | null | undefined): string => (isPre(band) ? 'PRE' : (band as string));
  const bandName = (band: string | null | undefined): string => {
    const b = bank().bands.find((x) => x.id === bandKey(band));
    return b ? b.name.en : '';
  };
  const bandCan = (band: string | null | undefined): string => {
    const b = bank().bands.find((x) => x.id === bandKey(band));
    return b ? b.can.en : '';
  };
  const skillTitle = (id: string): Pair => {
    const s = bank().skills.find((x) => x.id === id);
    return s ? s.title : {en: id, fa: id};
  };
  /* en-US, not the browser's own: the app's English is American, and a device
     set to en-GB would otherwise print "9 Nov 2026" here. */
  const fmtDate = (iso: string): string => new Date(iso).toLocaleDateString('en-US',
    {day: 'numeric', month: 'short', year: 'numeric'});

  const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5 12h13m-5.5-5.5L18 12l-5.5 5.5"/></svg>';
  const TICK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8.5 3.2 3.2L13 4.8"/></svg>';
  /* The section's own mark, the bars the toolbar tile draws: the kicker and
     the report opener wear it so this panel opens like every other section -
     a mark, a kicker, then the title. */
  const MARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M4.6 19.4h14.8"/><path d="M7 16V11"/><path d="M11 16V7.2"/>' +
    '<path d="M15 16v-3.4"/><path d="M19 16V4.8"/></svg>';

  /* ---------------------------------------------------------------- engine */

  /* Same word, however it was typed: case, curly apostrophes, spacing and a
     final full stop are not what a cloze is testing. */
  const normalize = (value: string | number | null | undefined): string => String(value == null ? '' : value)
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, '');

  const typedKinds = new Set(['cloze', 'transform', 'order']);

  function isCorrect(item: LevelItem, value: LevelAnswer | undefined): boolean {
    if (item.kind === 'mcq' || item.kind === 'error') {
      return typeof value === 'number' && value === item.answer;
    }
    if (!typedKinds.has(item.kind)) return false;
    if (value == null || value === '') return false;
    const given = Array.isArray(value) ? value.join(' ') : String(value);
    const wanted = (item.accept || []).map(normalize);
    return wanted.includes(normalize(given));
  }

  /* One paper for everyone: ten questions from each band, climbing A1 to C1.
     Nothing is chosen from the learner's answers, which is exactly what makes
     a raw count comparable between two people. */
  let paperIds: string[] | null = null;
  function paper(bank: LevelBank): string[] {
    if (paperIds) return paperIds;
    /* The recognition questions only. Writing is assessed, but it is marked
       against a rubric rather than answered, so it is not one of a band's ten:
       it has its own part, and joins the total there. */
    const skills = bank.blueprint.objective ||
      bank.blueprint.assessed.filter((s) => s !== 'writing');
    const ids: string[] = [];
    bank.blueprint.bands.forEach((band) => {
      skills.forEach((skill) => {
        bank.items.forEach((it) => {
          if (it.skill === skill && it.band === band) ids.push(it.id);
        });
      });
    });
    paperIds = ids;
    return ids;
  }
  const partSize = (bank: LevelBank): number => bank.blueprint.perBandTotal -
    ((bank.blueprint.perBand || {}).writing || 0);
  const FULL_BANDS = (bank: LevelBank): number => bank.blueprint.bands.length;

  /* The ids of one band, in the order the bank lists its skills. A part is a
     band, not a slice of one paper, because the paper is no longer the same
     length for two people: the route decides which bands are administered. */
  function bandIds(bank: LevelBank, band: string): string[] {
    return paper(bank).filter((id) => {
      const it = bank.items.find((x) => x.id === id);
      return it && it.band === band;
    });
  }
  function bandTally(bank: LevelBank, attempt: LevelAttempt, band: string): {ids: string[]; right: number; total: number; share: number} {
    const ids = bandIds(bank, band);
    const right = ids.filter((id) => {
      const it = bank.items.find((x) => x.id === id);
      return it && isCorrect(it, (attempt.answers || {})[id]);
    }).length;
    return {ids, right, total: ids.length,
            share: ids.length ? right / ids.length : 0};
  }

  /* The route. Everyone sits the core bands - A1, A2 and B1 - and the paper
     climbs into B2 and C1 only when the answers so far earn it. That is the
     whole adaptation: it changes which questions are asked, never what a
     right answer is worth, and a route that stops early cannot claim a band
     it never tested because the cutoffs are read against the full paper. */
  function route(bank: LevelBank, attempt: LevelAttempt): string[] {
    const bp = bank.blueprint;
    const core: string[] = (bp.core && bp.core.length ? bp.core : bp.bands.slice(0, 3)).slice();
    const upper: string[] = (bp.upper && bp.upper.length ? bp.upper : bp.bands.slice(3));
    let right = 0, total = 0;
    core.forEach((band) => {
      const t = bandTally(bank, attempt, band);
      right += t.right;
      total += t.total;
    });
    const share = total ? right / total : 0;
    if (share >= 0.65 && upper.length && upper[0]) {
      core.push(upper[0]);
      const second = bandTally(bank, attempt, upper[0]);
      if (second.share >= 0.6 && upper.length > 1 && upper[1]) core.push(upper[1]);
    }
    return core;
  }
  const partCount = (bank: LevelBank, attempt: LevelAttempt): number => route(bank, attempt || ({} as LevelAttempt)).length;
  const partBand = (bank: LevelBank, n: number, attempt: LevelAttempt): string | null => route(bank, attempt || ({} as LevelAttempt))[n] || null;
  function partIds(bank: LevelBank, n: number, attempt: LevelAttempt): string[] {
    const band = partBand(bank, n, attempt);
    return band ? bandIds(bank, band) : [];
  }
  /* One marked task per band, in band order, so a weak writer is met where
     they are rather than at the top of the ladder. */
  const writingIds = (bank: LevelBank): string[] => bank.blueprint.bands
    .map((band) => (bank.items.find((it) => it.skill === 'writing' && it.band === band))?.id)
    .filter((x): x is string => Boolean(x));

  /* What a sitting is made of, for the sheet that reports it.
     The duration used to be finishedAt - startedAt, so a paper opened on a
     Tuesday and finished a fortnight later reported 18795 minutes. Time is
     now counted as it is spent: every gap between two saves is added, and a
     gap longer than a few minutes is someone who left, so it is not. */
  const GAP_CAP_MS = 5 * 60 * 1000;
  function foldSpent(a: LevelAttempt | null | undefined): void {
    if (!a) return;
    const now = Date.now();
    const since = Number(a.seenAt) || now;
    const gap = now - since;
    if (gap > 0 && gap < GAP_CAP_MS) a.spentMs = (Number(a.spentMs) || 0) + gap;
    a.seenAt = now;
  }
  /* Attempts saved before this was timed carry no spentMs: their wall-clock
     span is used only when it is a plausible sitting, and otherwise the sheet
     says nothing about time rather than something untrue. */
  function minutesOf(a: LevelAttempt | null | undefined): number {
    if (!a) return 0;
    if (typeof a.spentMs === 'number') return Math.max(1, Math.round(a.spentMs / 60000));
    const span = a.finishedAt && a.startedAt ? (a.finishedAt - a.startedAt) / 60000 : 0;
    return span > 0 && span <= 300 ? Math.max(1, Math.round(span)) : 0;
  }

  function blankAttempt(): LevelAttempt {
    return {
      startedAt: Date.now(),
      seenAt: Date.now(),
      spentMs: 0,
      part: 0,
      answers: {},
      practice: {writing: {}, speaking: {}},
      /* The bands this attempt administered. Kept on the attempt so a saved
         paper reopens with the route it was actually given, not with the
         route this build would choose from the same answers today. */
      bands: [],
      finishedAt: 0,
    };
  }

  /* " · 17 min" or nothing. A stored result from before the sitting was timed
     can carry a number that is not a duration (a paper left open for a
     fortnight wrote 18795), and a report that prints it states something
     false about the learner's time. */
  function durLabel(m: number | null | undefined): string {
    const n = Number(m);
    return n >= 1 && n <= 300 ? ' · ' + Math.round(n) + ' min' : '';
  }

  const hasAnswer = (attempt: LevelAttempt, id: string): boolean => {
    const v = attempt.answers[id];
    return v !== undefined && v !== '' && (!Array.isArray(v) || v.length > 0);
  };

  /* The level is the count, read against the cutoffs in the bank: eight right
     out of fifty is A1, seventeen A2, twenty-six B1, thirty-five B2, forty-four
     C1. The same fractions are applied to a skill's own total, so grammar out
     of fifteen and reading out of ten are read on one ruler. */
  function levelFromCorrect(right: number, total: number, cutoffs: number[]): string | null {
    if (!total) return null;
    const share = right / total;
    let level: string | null = null;
    BANDS.forEach((band, k) => { const c = cutoffs[k]; if (c != null && share >= c) level = band; });
    return level;
  }

  /* ------------------------------------------------------------ writing mark

     A written answer cannot be marked by a key, so it is marked by the four
     things the rubric on screen already names: enough words, enough sentences,
     the linking the task asked for, and a spot check for slips. Everything
     here is deterministic and visible to the learner - the same text always
     earns the same points, and the card says which point failed and why.

     What this is not: a judge of style. It cannot hear whether a sentence is
     natural, so it never claims to. The report calls the result "rubric
     points", which is what it is. */

  const SLIPS: [RegExp, string][] = [
    [/\b(he|she|it)\s+don'?t\b/i, "he/she/it with don't"],
    [/\b(i|you|we|they)\s+doesn'?t\b/i, "doesn't after a plural subject"],
    [/\b(i|you|we|they)\s+(is|was)\b/i, 'is/was after a plural subject'],
    [/\b(he|she|it)\s+(are|were)\b/i, 'are/were after a singular subject'],
    [/\ba\s+(?!(user|university|useful|usual|one|euro))[aeiou]\w*/i, 'a before a vowel'],
    [/\ban\s+(?!(hour|honest|honor|heir))[^aeiou\s]\w*/i, 'an before a consonant'],
    [/\bmore\s+\w+er\b/i, 'double comparative'],
    [/\bmost\s+\w+est\b/i, 'double superlative'],
  ];

  function writingSlips(text: string | null | undefined): string[] {
    const t = String(text || '').trim();
    if (!t) return ['nothing written yet'];
    const slips: string[] = [];
    if (/^[a-z]/.test(t)) slips.push('the first word is not capitalised');
    if (!/[.!?]\s*$/.test(t)) slips.push('no full stop at the end');
    if (/(^|\s)i(\s|$|[,.])/.test(t)) slips.push('"i" in lower case');
    if (/ {2,}/.test(t)) slips.push('double spaces');
    if (/\s+[,.!?;:]/.test(t)) slips.push('a space before punctuation');
    SLIPS.forEach(([re, label]) => { if (re.test(t)) slips.push(label); });
    return slips;
  }

  function markWriting(bank: LevelBank, item: LevelItem, text: string): WritingMark {
    const scale = (bank.writingScale || {})[item.band] || {words: 30, sentences: 3};
    const body = String(text || '');
    const words = (body.match(/[A-Za-z][A-Za-z'’-]*/g) || []).length;
    const sentences = body.split(/[.!?]+/).filter((s) => s.trim().length > 1).length;
    const lower = ' ' + body.toLowerCase().replace(/[’]/g, "'") + ' ';
    const needs = item.needs || [];
    const linked = needs.filter((n) => lower.includes(n));
    const slips = writingSlips(text);
    const parts: {id: string; ok: boolean; note: string}[] = [
      {id: 'length', ok: words >= scale.words, note: `${words}/${scale.words} words`},
      {id: 'sentences', ok: sentences >= scale.sentences,
       note: `${sentences}/${scale.sentences} sentences`},
      {id: 'link', ok: linked.length > 0,
       note: linked.length ? `found "${linked[0] as string}"` : `wanted ${needs.slice(0, 2).join(' / ') || 'a link'}`},
      /* Nothing written is not "clean": it is empty, and an empty task has
         to count as wrong or a skipped paper would score. */
      {id: 'accuracy', ok: words > 0 && slips.length <= 1,
       note: words ? (slips.length ? (slips[0] as string) : 'no slips found') : 'nothing to check'},
    ];
    return {points: parts.filter((p) => p.ok).length, total: parts.length,
            parts, words, sentences, slips};
  }

  function writingResult(bank: LevelBank, attempt: LevelAttempt): WritingResult {
    const picks = (attempt.practice && attempt.practice.writing) || {};
    const marks = writingIds(bank).map((id) => {
      const item = bank.items.find((it) => it.id === id) as LevelItem;
      const text = ((picks[id] || {}).text) || '';
      return {id, band: item.band, text, mark: markWriting(bank, item, text)};
    });
    const points = marks.reduce((n, m) => n + m.mark.points, 0);
    const total = marks.reduce((n, m) => n + m.mark.total, 0);
    const cutoffs = bank.blueprint.cutoffs;
    return {
      ...{
        scored: 'rubric',
        band: levelFromCorrect(points, total, cutoffs),
        right: points,
        total,
        asked: 0,
        share: total ? Math.round((points / total) * 100) : 0,
        bands: [] as {band: string; total: number; right: number}[],
        marks,
      },
      ...confidenceFor(points, total, cutoffs),
    };
  }

  /* How much a count lets us claim: a score that sits within one standard
     error of a cutoff could be a band either way. */
  function confidenceFor(right: number, total: number, cutoffs: number[]): {se: number; confidence: string; margin: number} {
    const p = total ? right / total : 0;
    const se = total ? Math.sqrt((p * (1 - p)) / total) : 0.5;
    const near = cutoffs.some((c) => Math.abs(p - c) <= se);
    return {
      se: Math.round(se * 100) / 100,
      confidence: near ? 'medium' : 'high',
      margin: near ? 1 : 0,
    };
  }

  function skillResult(bank: LevelBank, attempt: LevelAttempt, skill: string): SkillResultLike {
    const rows: Record<string, {band: string; total: number; right: number}> = {};
    let right = 0;
    let answered = 0;
    const sitting = sittingIds(bank, attempt);
    sitting.forEach((id) => {
      const item = bank.items.find((it) => it.id === id);
      if (!item || item.skill !== skill) return;
      const row = (rows[item.band] = rows[item.band] || {band: item.band, total: 0, right: 0});
      row.total++;
      answered++;
      if (isCorrect(item, attempt.answers[id])) {
        row.right++;
        right++;
      }
    });
    /* The denominator is the skill's whole bank, not the part of it this
       route administered: an item that was never asked is not evidence, and
       counting it in the numerator would be the same as marking it right.
       This is what stops a short route from reporting a high band. */
    const total = (bank.blueprint.perBand[skill] || 0) * FULL_BANDS(bank);
    const cutoffs = bank.blueprint.cutoffs;
    return {
      band: levelFromCorrect(right, total, cutoffs),
      bands: BANDS.filter((b) => rows[b]).map((b) => rows[b] as {band: string; total: number; right: number}),
      right,
      total,
      asked: answered,
      share: total ? Math.round((right / total) * 100) : 0,
      ...confidenceFor(right, total, cutoffs),
    };
  }

  /* Every objective question this route asked. A skipped band contributes
     nothing, which is exactly how it is reported. */
  function sittingIds(bank: LevelBank, attempt: LevelAttempt): string[] {
    const bands = (attempt.bands && attempt.bands.length)
      ? attempt.bands : route(bank, attempt);
    const out: string[] = [];
    bands.forEach((band) => out.push(...bandIds(bank, band)));
    return out;
  }

  function compute(bank: LevelBank, attempt: LevelAttempt): LevelResult {
    attempt.bands = route(bank, attempt);
    const objective = bank.blueprint.objective ||
      bank.blueprint.assessed.filter((s) => s !== 'writing');
    const skills: Record<string, SkillResultLike> = {};
    objective.forEach((skill) => {
      skills[skill] = skillResult(bank, attempt, skill);
    });
    const writing = writingResult(bank, attempt);
    skills.writing = writing as unknown as SkillResultLike;
    const cutoffs = bank.blueprint.cutoffs;
    const right = objective.reduce((n, sk) => n + (skills[sk]?.right || 0), 0);
    const total = objective.reduce((n, sk) => n + (skills[sk]?.total || 0), 0);
    /* One ruler for both: a task is worth up to one question, marked in
       quarters, so fifty recognition questions and five tasks make 55. */
    const perTask = bank.blueprint.writingPoints || 4;
    const earned = right + (perTask ? writing.right / perTask : 0);
    const outOf = total + writing.marks.length;
    const sitting = sittingIds(bank, attempt);
    /* Two numbers, kept apart because they mean different things. `questions`
       is how many this attempt answered - a run that skipped a part has fewer,
       and the report has to say so. `paper` is how many the assessment asks,
       which is the bank's own blueprint and never a property of one attempt:
       the certificate printed the answered count as if it were the size of the
       test, so a half-finished run issued a sheet for "36 questions". */
    const questions = sitting.filter((id) => hasAnswer(attempt, id)).length +
      writing.marks.filter((m) => m.text.trim()).length;
    const paperSize = sitting.length + writing.marks.length;
    const practice: Record<string, {rated: number; total: number; picks: unknown}> = {};
    bank.blueprint.practice.forEach((skill) => {
      const picks = (attempt.practice && attempt.practice[skill]) || {};
      const tasks = bank.items.filter((it) => it.skill === skill);
      practice[skill] = {
        rated: Object.keys(picks).filter((k) => picks[k] && picks[k].rating).length,
        total: tasks.length,
        picks,
      };
    });
    return {
      ...{
      at: new Date().toISOString(),
      overall: levelFromCorrect(earned, outOf, cutoffs) || PRE,
      right,
      total,
      earned: Math.round(earned * 100) / 100,
      outOf,
      share: outOf ? Math.round((earned / outOf) * 100) : 0,
      skills,
      practice,
      questions,
      asked: sitting.length,
      paper: paperSize,
      /* What the route did, in the order a learner needs it: which bands
         were asked, how far it climbed, and whether it stopped on purpose. */
      bands: attempt.bands.slice(),
      route: attempt.bands.length >= FULL_BANDS(bank) ? 'full'
        : (attempt.bands.length > (bank.blueprint.core || []).length ? 'plus-B2' : 'core'),
      stoppedEarly: attempt.bands.length < FULL_BANDS(bank),
      minutes: minutesOf(attempt),
      completion: questions >= paperSize ? 'complete' : 'partial',
      },
      ...confidenceFor(earned, outOf, cutoffs),
    };
  }

  /* --------------------------------------------------------------- storage */

  /* An attempt is worth resuming only while it is unfinished. Finishing deletes
     the attempt, but the account sync records writes and never learns about a
     deletion, so a spent paper can be pulled back onto the device. An attempt
     begun before the newest result therefore belongs to the check that result
     reports, and reopening it would hand the learner the sheet they have just
     finished. Retake and the Level stat want a check, not that old sheet: they
     start a new paper, and only a paper still being written is resumed. */
  function resumable(a: LevelAttempt | null | undefined): boolean {
    if (!a || typeof a !== 'object' || a.finishedAt) return false;
    const result = read<LevelResult | null>(KEY.result, null);
    const done = result && result.at ? Date.parse(result.at) : 0;
    const began = Number(a.startedAt) || 0;
    return !(done && began && began < done);
  }

  function attemptState(): LevelAttempt {
    if (state) return state;
    state = read<LevelAttempt | null>(KEY.attempt, null) || blankAttempt();
    /* A half-finished paper is read back after an update, and the paper it was
       written on may not have had the shape it has now: no writing box, no
       speaking box, no part number. Reading those as if they were this
       build's is how a saved attempt came back as a blank sheet - the first
       tap on a question threw on `undefined`, and on the phone a throw inside
       a paint is an empty panel with nothing to scroll. */
    state.answers = state.answers || {};
    state.practice = state.practice || {};
    (['writing', 'speaking'] as const).forEach((k) => { const st = state as LevelAttempt; st.practice[k] = st.practice[k] || {}; });
    /* The route is a function of the answers, so the saved attempt has to be
       asked how many parts it had - asking the bare bank gives the three-part
       core and would send a learner who was halfway through B2 back to Part 1. */
    const rooms = doc ? partCount(bank(), state) : 0;
    if (typeof state.part !== 'number' || state.part < 0 || (rooms && state.part >= rooms)) {
      state.part = 0;
    }
    return state;
  }
  function saveAttempt(now?: boolean): void {
    if (saveTimer) clearTimeout(saveTimer);
    if (now) { foldSpent(state); if (state) write(KEY.attempt, state); return; }
    saveTimer = setTimeout(() => { if (state) write(KEY.attempt, state); }, 350);
  }

  /* Every missed item is a diagnosis the app already made and used to throw
     away: the item knows its skill and its subskill, and the item itself has
     the prompt, the options and the explanation. Writing those into the error
     log is what turns one paper into a profile, and the drill can then ask the
     same questions again without a second copy of the bank. */
  function recordMisses(attempt: LevelAttempt): void {
    if (!doc) return;
    const log0 = ports.errorLog.read();
    if (!log0 || typeof log0 !== 'object') return;
    let log: unknown = log0;
    const today = ports.dayKey();
    sittingIds(bank(), attempt).forEach((id) => {
      if (!hasAnswer(attempt, id)) return;
      const item = bank().items.find((it) => it.id === id);
      if (!item || isCorrect(item, attempt.answers[id])) return;
      if (!Array.isArray(item.options) || typeof item.answer !== 'number') return;
      const sub: Pair = item.subskill || {en: '', fa: ''};
      const key = 'level:' + String(sub.en || item.skill || 'other')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-');
      log = ports.errorLog.note(log,
        {key: key, en: sub.en || item.skill || 'Other', fa: sub.fa || ''},
        {id: item.id, kind: 'choice', prompt: item.prompt, options: item.options,
         answer: item.answer, why: item.why || {en: '', fa: ''},
         detail: item.ability || {en: '', fa: ''}}, today);
    });
    ports.errorLog.write(log);
    ports.errorLog.refresh();
  }

  function recordItems(result: LevelResult, attempt: LevelAttempt): void {
    void result;
    const stats = read<Record<string, {a: number; c: number}>>(KEY.items, {});
    sittingIds(bank(), attempt).filter((id) => hasAnswer(attempt, id)).forEach((id) => {
      const item = bank().items.find((it) => it.id === id);
      if (!item) return;
      const row = stats[id] || {a: 0, c: 0};
      row.a++;
      if (isCorrect(item, attempt.answers[id])) row.c++;
      stats[id] = row;
    });
    write(KEY.items, stats);
  }

  /* ------------------------------------------------------------------ hero */

  const ladder = (active: string | null): string => '<div class="lv-ladder" aria-hidden="true">' +
    BANDS.map((b) => `<span class="lv-rung${active && bandIndex(active) >= bandIndex(b) ? ' on' : ''}" data-band="${b}">${b}</span>`).join('') +
    '</div>';

  function renderIntro(): void {
    const result = readResult();
    const history = read<LevelResult[]>(KEY.history, []);
    const resumed = read<LevelAttempt | null>(KEY.attempt, null);
    const touched = resumable(resumed) && !result;

    const hero = result
      ? `<div class="lv-bigband" data-band="${bandKey(result.overall)}">
           <div class="lv-disc" aria-hidden="true">${bandLabel(result.overall)}</div>
           <div>
             <b>${esc(bandName(result.overall))}</b>
             <p>${esc(bandCan(result.overall))}</p>
           </div>
         </div>
         ${ladder(result.overall)}
         <div class="lv-wait">
           <div>
             <b>Sat once, on ${fmtDate(result.at)}.</b>
             <p class="lv-fa" dir="rtl" lang="fa">این سنجش یک بار انجام می‌شود و دوباره باز نمی‌شود.</p>
           </div>
         </div>`
      : `${ladder(null)}`;

    const actions = result
      ? `<button class="lv-btn lv-cta" data-act="result">
           <span>See the full report
             <small>${fmtDate(result.at)} · ${bandLabel(result.overall)} · ${result.right}/${result.total} correct${durLabel(result.minutes)}</small>
           </span>${ARROW}</button>`
      : `<button class="lv-btn lv-cta" data-act="start">
           <span>${touched ? 'Continue the assessment' : 'Start the assessment'}${touched ? '<small>Your place is saved</small>' : ''}</span>${ARROW}</button>
         ${touched ? `<button class="lv-btn ghost" data-act="restart">Start over</button>` : ''}`;

    const hist = history.length > 1
      ? `<div class="lv-hist"><h4>Earlier assessments</h4>${history.slice(1, 7).map((h) => `
          <div class="lv-histrow" data-band="${bandKey(h.overall)}">
            <span>${fmtDate(h.at)}</span>
            <span class="lv-dots">${BANDS.map((b) =>
              `<i style="opacity:${h.overall && bandIndex(h.overall) >= bandIndex(b) ? 1 : .18}"></i>`).join('')}</span>
            <span>${bandLabel(h.overall)}</span>
          </div>`).join('')}</div>`
      : '';

    body().innerHTML = `<div class="lv-wrap">
      <section class="lv-hero">
        <div class="lv-eyebrow"><span class="lv-mark">${MARK}</span><span>${result ? 'Assessment complete' : 'Level check'}</span></div>
        <h2 class="lv-h">${result ? 'Your level, assessed once' : 'Where does your English actually sit?'}</h2>
        ${hero}
        <div class="lv-actions">${actions}</div>
      </section>
      ${hist}
    </div>`;
  }

  /* ------------------------------------------------------------------ test */

  function groupBySkill(ids: string[]): {skill: string; ids: string[]}[] {
    const groups: {skill: string; ids: string[]}[] = [];
    ids.forEach((id) => {
      const item = bank().items.find((it) => it.id === id);
      if (!item) return;
      let g = groups.find((x) => x.skill === item.skill);
      if (!g) { g = {skill: item.skill, ids: []}; groups.push(g); }
      g.ids.push(id);
    });
    return groups;
  }

  /* A scenario is the situation, and a stimulus is the thing in the learner's
     hand: a sign, a table, a chat. Both are plain data from the bank and are
     escaped here - the page draws them, it never runs them. */
  function scenarioBlock(item: LevelItem): string {
    if (!item.scenario) return '';
    return `<div class="lv-scenario">
      <span class="lv-scenario-tag">Situation</span>
      <p>${esc(item.scenario.en)}</p>
      ${faLine(item.scenario.fa)}
    </div>`;
  }

  function stimulusBlock(item: LevelItem): string {
    const st = item.stimulus;
    if (!st) return '';
    let inner = '';
    if (st.kind === 'note') {
      inner = `<div class="lv-note-card"><pre>${esc(st.text || '')}</pre></div>`;
    } else if (st.kind === 'table') {
      inner = `<div class="lv-table-wrap"><table class="lv-table">
        <thead><tr>${(st.head || []).map((h) =>
          `<th>${esc(typeof h === 'string' ? h : (h.en || ''))}</th>`).join('')}</tr></thead>
        <tbody>${(st.rows || []).map((row) =>
          `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}
        </tbody></table></div>`;
    } else if (st.kind === 'message') {
      inner = `<div class="lv-chat">${(st.lines || []).map((line) => `
        <div class="lv-bubble"><span>${esc(line.who)}</span><p>${esc(line.text)}</p></div>`).join('')}</div>`;
    }
    return `<figure class="lv-stimulus">
      <figcaption>${esc((st.title || {}).en || '')}</figcaption>
      ${inner}
      <p class="lv-sr">${esc((st.title || {}).fa || '')}</p>
    </figure>`;
  }

  function passageBlock(item: LevelItem): string {
    const p = bank().passages.find((x) => x.id === item.passage);
    if (!p) return '';
    return `<div class="lv-passage">
      <h4>${esc(p.title.en)}</h4>
      <p>${esc(p.text.en)}</p>
      <details><summary>Persian — ترجمهٔ فارسی</summary>${faLine(p.text.fa)}</details>
    </div>`;
  }

  function answerOf(id: string): LevelAnswer | undefined {
    return attemptState().answers[id];
  }

  function questionCard(item: LevelItem, number: number): string {
    const value = answerOf(item.id);
    const done = value !== undefined && value !== '';
    const read = item.kind === 'reading' || item.passage;
    const head = `<div class="lv-qh">
        <span class="lv-qn">${number}</span>
        ${bandPill(item.band)}
        <span class="lv-subskill">${esc(item.subskill.en)}</span>
        ${done ? `<span class="lv-tick" role="img" aria-label="answered">${TICK}</span>` : ''}
      </div>`;

    const audio = item.say
      ? `<button class="lv-play" type="button" data-rec="${item.id}">
           <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M8 5.4v13.2L19 12Z"/></svg>
           Play the recording
         </button>
         <details class="lv-transcript"><summary>Transcript (try without it)</summary>
           <p>${esc(item.say)}</p></details>`
      : '';

    let answerUi = '';
    if (item.kind === 'mcq' || item.kind === 'error') {
      answerUi = `<div class="lv-opts">${(item.options || []).map((opt, k) => `
        <label class="lv-opt${value === k ? ' on' : ''}">
          <input type="radio" name="lv-${item.id}" value="${k}" data-answer="${item.id}"
            ${value === k ? 'checked' : ''}>
          <span class="lv-od" aria-hidden="true">${LETTERS[k]}</span>
          <span class="lv-ot">${esc(opt)}</span>
        </label>`).join('')}</div>`;
    } else if (item.kind === 'cloze') {
      answerUi = `<input class="lv-input" type="text" data-typed="${item.id}"
        value="${esc(value == null || Array.isArray(value) ? '' : String(value))}" autocomplete="off" spellcheck="false"
        placeholder="Type the missing word — واژهٔ جاافتاده" aria-label="Your answer">`;
    } else if (item.kind === 'transform') {
      answerUi = `<textarea class="lv-textarea" data-typed="${item.id}" dir="auto"
        placeholder="Write the full sentence — جملهٔ کامل را بنویس"
        aria-label="Your answer">${esc(value == null || Array.isArray(value) ? '' : String(value))}</textarea>`;
    } else if (item.kind === 'order') {
      const picked = Array.isArray(value) ? value : [];
      const rest = (item.tokens || []).filter((t) => !picked.includes(t));
      answerUi = `<div class="lv-compose" data-compose="${item.id}">
          <div class="lv-built">${picked.length
            ? picked.map((t, k) => `<button type="button" class="lv-token on" data-pick="${item.id}" data-k="${k}">${esc(t)}</button>`).join('')
            : '<span class="lv-hintline">Tap the words in order</span>'}</div>
          <div class="lv-pool">${rest.map((t) => `<button type="button" class="lv-token" data-add="${item.id}" data-token="${esc(t)}">${esc(t)}</button>`).join('')}</div>
        </div>`;
    }

    return `${read ? '' : ''}<div class="lv-q${done ? ' answered' : ''}" id="lvq-${item.id}">
      ${head}
      ${scenarioBlock(item)}
      ${stimulusBlock(item)}
      <p class="lv-stem">${esc(item.prompt.en)}</p>
      ${faLine(item.prompt.fa)}
      ${audio}
      ${answerUi}
    </div>`;
  }

  /* A quiet strip of the route: what has been sat, where the learner is, and
     which bands were not opened because the evidence did not ask for them. */
  function routeBar(bands: string[], at: number): string {
    return bands.map((b, k) =>
      `<span class="lv-rstep${k === at ? ' now' : ''}${k < at ? ' done' : ''}">${b}</span>`).join('');
  }

  function bandPill(band: string | null | undefined): string {
    return `<span class="lv-band" data-band="${bandKey(band)}">${bandLabel(band)}</span>`;
  }

  function renderTest(): void {
    const a = attemptState();
    /* The route is recomputed from the answers, so the part the learner is
       looking at and the length of the paper both move with their evidence.
       `a.bands` is what was agreed when the part was opened; it is refreshed
       here so a completed core grows the paper before the next part. */
    a.bands = route(bank(), a);
    const bands = a.bands;
    const band = partBand(bank(), a.part, a);
    const ids = partIds(bank(), a.part, a);
    const parts = bands.length;
    const answered = ids.filter((id) => hasAnswer(a, id)).length;
    const groups = groupBySkill(ids);
    let n = a.part * partSize(bank());

    const blocks = groups.map((g) => {
      /* One passage, not one per question: the questions that share a text sit
         right under it. */
      const shown = new Set<string>();
      return `<div class="lv-skillblock">
        <div class="lv-caption">
          <span>${esc(skillTitle(g.skill).en)}</span>
          <span class="lv-fa" dir="rtl" lang="fa">${esc(skillTitle(g.skill).fa)}</span>
        </div>
        ${g.ids.map((id) => {
          const item = bank().items.find((it) => it.id === id);
          n++;
          if (!item) return '';
          let text = '';
          if (item.passage && !shown.has(item.passage)) {
            shown.add(item.passage);
            text = passageBlock(item);
          }
          return text + questionCard(item, n);
        }).join('')}
      </div>`;
    }).join('');

    body().innerHTML = `<div class="lv-wrap">
      <div class="lv-top">
        <div class="lv-toprow">
          <span class="lv-step">Part ${a.part + 1} of ${parts} · ${band}</span>
          <span class="lv-secttl">${groups.map((g) => skillTitle(g.skill).en).join(' · ')}</span>
          <span class="lv-count" data-count>${answered} of ${ids.length} answered</span>
        </div>
        <div class="lv-toptrack"><i data-track style="width:${ids.length ? Math.round(answered / ids.length * 100) : 0}%"></i></div>
        <button class="lv-exit" type="button" data-act="pause">Pause and keep my place</button>
      </div>
      <div class="lv-route" data-route>${routeBar(bands, a.part)}</div>
      ${blocks}
      <div class="lv-foot">
        ${a.part > 0 ? '<button class="lv-btn ghost" data-act="prev" type="button">Previous part</button>' : ''}
        <button class="lv-btn" data-act="part" type="button">
          ${a.part + 1 >= parts ? 'Writing tasks' : 'Next part'}
        </button>
        <span class="lv-menu" data-hint>${answered} of ${ids.length} in this part</span>
        <span class="lv-keys"><kbd>1</kbd>–<kbd>4</kbd> answer</span>
      </div>
    </div>`;
    warned = false;
  }

  /* --------------------------------------------------------------- writing */

  const MARK_LABEL: Record<string, string> = {length: 'enough words', sentences: 'enough sentences',
                      link: 'links its ideas', accuracy: 'no slips'};

  function markChips(mark: WritingMark, scale: {words: number; sentences: number}): string {
    return `<span class="lv-wmh">Marked on the rubric — <b>${mark.points}/4</b>` +
      `<i>${scale.words}+ words, ${scale.sentences}+ sentences</i></span>` +
      `<span class="lv-wms">${mark.parts.map((p) =>
        `<span class="lv-wmk${p.ok ? ' on' : ''}">${p.ok ? TICK : ''}` +
        `${MARK_LABEL[p.id]} <i>${esc(p.note)}</i></span>`).join('')}</span>`;
  }

  function renderWriting(): void {
    const a = attemptState();
    const picks = a.practice.writing || (a.practice.writing = {});
    const tasks = writingIds(bank()).map((id) => bank().items.find((it) => it.id === id) as LevelItem);
    const written = tasks.filter((it) => String((picks[it.id] || {}).text || '').trim()).length;
    const cards = tasks.map((item, k) => {
      const pick = picks[item.id] || {};
      const text = pick.text || '';
      const scale = (bank().writingScale || {})[item.band] || {words: 30, sentences: 3};
      const mark = markWriting(bank(), item, text);
      const done = String(text).trim().length > 0;
      return `<div class="lv-q${done ? ' answered' : ''}" id="lvq-${item.id}">
        <div class="lv-qh">
          <span class="lv-qn">${k + 1}</span>
          ${bandPill(item.band)}
          <span class="lv-subskill">${esc(item.subskill.en)}</span>
          ${done ? `<span class="lv-tick" role="img" aria-label="answered">${TICK}</span>` : ''}
        </div>
        <p class="lv-stem">${esc(item.prompt.en)}</p>
        ${faLine(item.prompt.fa)}
        <textarea class="lv-textarea" data-practice="${item.id}" dir="auto"
          placeholder="Write your answer here — بنویس">${esc(text)}</textarea>
        <div class="lv-wmark" data-mark="${item.id}">${markChips(mark, scale)}</div>
      </div>`;
    }).join('');

    body().innerHTML = `<div class="lv-wrap">
      <div class="lv-top">
        <div class="lv-toprow">
          <span class="lv-step">Writing</span>
          <span class="lv-secttl">One task per band</span>
          <span class="lv-count" data-wcount>${written} of ${tasks.length} written</span>
        </div>
        <div class="lv-toptrack"><i data-wtrack style="width:${tasks.length ? Math.round(written / tasks.length * 100) : 0}%"></i></div>
        <button class="lv-exit" type="button" data-act="pause">Pause and keep my place</button>
      </div>
      <div class="lv-callout">
        <b>Writing is scored, and you can see the marks as you type.</b>
        <p>Each task is worth four points: enough words for the band, enough sentences, the linking
          the task asks for, and a spot check for slips. One task is worth one question in the total,
          so a strong paragraph cannot outweigh fifty answers — and a blank one counts as wrong.</p>
        ${faLine('نوشتن نمره می‌گیرد و نمره را همان‌طور که می‌نویسی می‌بینی. هر تمرین چهار امتیاز دارد: ' +
          'واژهٔ کافی برای سطح، جملهٔ کافی، پیوندی که تمرین می‌خواهد و یک بررسی نمونه‌ای. هر تمرین ' +
          'به اندازهٔ یک پرسش در مجموع می‌ارزد و تمرین خالی اشتباه حساب می‌شود.')}
      </div>
      ${cards}
      <div class="lv-foot">
        <button class="lv-btn" data-act="finish" type="button">See my level</button>
        <span class="lv-menu">${tasks.length - written} still empty</span>
      </div>
    </div>`;
    warned = false;
  }

  /* -------------------------------------------------------------- practice */

  function renderPractice(): void {
    const a = attemptState();
    const tasks = bank().items.filter((it) => it.skill === 'speaking');
    const cards = tasks.map((item, k) => {
      const pick = (a.practice[item.skill] || {})[item.id] || {};
      const speaking = item.kind === 'speaking';
      return `<div class="lv-q${pick.rating ? ' answered' : ''}" id="lvq-${item.id}">
        <div class="lv-qh">
          <span class="lv-qn">${k + 1}</span>
          ${bandPill(item.band)}
          <span class="lv-skself">${speaking ? 'speaking' : 'writing'} · not assessed</span>
        </div>
        <p class="lv-stem">${esc(item.prompt.en)}</p>
        ${faLine(item.prompt.fa)}
        <p class="lv-note">${esc(item.why.en)}</p>
        ${speaking
          ? `<button class="lv-btn ghost" type="button" data-timer="${item.id}">
               <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>
               30-second timer
             </button>
             <span class="lv-timer" hidden>speaking… <b>30s</b></span>`
          : `<textarea class="lv-textarea" data-practice="${item.id}" dir="auto"
               placeholder="Write your answer here — بنویس">${esc(pick.text || '')}</textarea>`}
        <div class="lv-rublabel">Optional: which describes your answer?</div>
        <div class="lv-rubric">${bank().rubric.map((r) => `
          <label class="lv-opt${Number(pick.rating) === r.points ? ' on' : ''}">
            <input type="radio" name="pr-${item.id}" value="${r.points}" data-rating="${item.id}"
              ${Number(pick.rating) === r.points ? 'checked' : ''}>
            <span class="lv-od" aria-hidden="true">${r.points}</span>
            <span class="lv-ot">${esc(r.text.en)}<br><span class="fa" dir="rtl" lang="fa">${esc(r.text.fa)}</span></span>
          </label>`).join('')}
        </div>
      </div>`;
    }).join('');

    body().innerHTML = `<div class="lv-wrap">
      <div class="lv-top">
        <div class="lv-toprow">
          <span class="lv-step">Practice</span>
          <span class="lv-secttl">Speaking</span>
          <span class="lv-count">not part of the level</span>
        </div>
      </div>
      <div class="lv-callout">
        <b>Speaking is reported as not assessed.</b>
        <p>These tasks are here to practice, and to rate yourself against a rubric. They are never
          averaged into your level, because a self-rating is not a proficiency score. Writing is
          scored, on the page before this one.</p>
        ${faLine('گفتن «سنجیده‌نشده» گزارش می‌شود. این تمرین‌ها برای تمرین و سنجش خودت با معیار است و هرگز در سطح کلی میانگین نمی‌شود، چون خودسنجی نمرهٔ مهارت نیست. نوشتن در صفحهٔ پیش نمره می‌گیرد.')}
      </div>
      ${cards}
      <div class="lv-foot">
        <button class="lv-btn" data-act="finish" type="button">See my level</button>
        <span class="lv-menu">you can skip this part</span>
      </div>
    </div>`;
  }

  /* ---------------------------------------------------------------- report */

  function confidenceChip(skill: SkillResultLike): string {
    if (!skill.confidence) return '';
    const words: Record<string, string> = {high: 'high confidence', medium: 'moderate confidence', low: 'low confidence'};
    return `<span class="lv-conf c-${skill.confidence}">${words[skill.confidence] || skill.confidence}` +
      (skill.margin ? ' · ±1 band' : '') + `</span>`;
  }

  /* The can-do line for the band a skill actually reached. Nothing above it
     is printed: a statement the paper did not test is a promise, not a
     result. */
  function canDoLine(skill: string, band: string | null): Pair | null {
    const s = bank().skills.find((x) => x.id === skill);
    const line = s && s.canDo && band && !isPre(band) ? s.canDo[band] : null;
    return line || null;
  }

  function routeSentence(result: LevelResult): string {
    if (!result.bands) {
      return 'This report predates the adaptive route; it was marked on the earlier fixed paper.';
    }
    const bands = result.bands;
    const core = bank().blueprint.core || [];
    const climbed = bands.filter((b) => !core.includes(b));
    if (!result.stoppedEarly) {
      return `The paper ran its full route — ${bands.join(' → ')} — because your answers supported the climb.`;
    }
    if (climbed.length) {
      return `The paper climbed to ${bands[bands.length - 1]} and stopped there, because the evidence from ${bands[0]}–${bands[bands.length - 1]} was already clear.`;
    }
    return `The paper covered ${bands.join(' → ')} and stopped. B2 and C1 were not opened, so this result cannot claim them — that is a ceiling, not a failure.`;
  }

  function renderResult(): void {
    const result = readResult();
    if (!result) { view = 'intro'; renderIntro(); return; }
    const legacy = Boolean(result.legacy);
    const history = read<{at: string; overall: string; skills?: unknown}[]>(KEY.history, []);
    const prev = history[1] || null;

    const rows = bank().skills.map((s) => {
      const r = result.skills[s.id];
      if (!s.assessed || !r) {
        return `<div class="lv-skillrow lv-unassessed" data-band="none">
          <span class="lv-skname">${esc(s.title.en)}
            <small dir="rtl" lang="fa">${esc(s.title.fa)}</small></span>
          <span class="lv-skband"><span class="lv-band" data-band="none">not assessed</span></span>
          <span class="lv-skev">${esc(s.blurb.en)}</span>
        </div>`;
      }
      /* Writing is counted, not answered, so its evidence is rubric points -
         saying "9 of 20 correct" there would describe the wrong thing. */
      const evidence = r.scored === 'rubric'
        ? `${r.right} of ${r.total} rubric points (${r.share}%)`
        : r.asked === r.total
          ? `${r.right} of ${r.total} correct (${r.share}%)`
          : `${r.right} of ${r.asked} asked correct — ${r.share}% of the whole skill`;
      return `<div class="lv-skillrow" data-band="${bandKey(r.band)}">
        <span class="lv-skname">${esc(s.title.en)}
          <small dir="rtl" lang="fa">${esc(s.title.fa)}</small></span>
        <span class="lv-skband">${bandPill(r.band)}</span>
        <span class="lv-evidence">${evidence}</span>
        ${confidenceChip(r)}
        <span class="lv-scale">${BANDS.map((_b, k) =>
          `<i class="${k <= bandIndex(r.band) ? 'on' : ''}"></i>`).join('')}</span>
      </div>`;
    }).join('');

    const measured = bank().blueprint.assessed
      .map((id) => ({id, ...result.skills[id]}))
      .filter((x) => x.total);
    const strongest = measured.slice().sort((a, b) => bandIndex(b.band) - bandIndex(a.band))[0];
    const weakest = measured.slice().sort((a, b) => bandIndex(a.band) - bandIndex(b.band))[0];
    const tied = strongest && weakest &&
      bandIndex(strongest.band) === bandIndex(weakest.band);
    const advice: [string, string] = tied
      ? ['Stories at my level', 'stories']
      : {
        grammar: ['Open grammar', 'grammar'],
        vocabulary: ['Open vocabulary', 'vocab'],
        reading: ['Read a story', 'stories'],
        listening: ['Open listening', 'listen'],
        interaction: ['Practise a conversation', 'chat'],
        mediation: ['Practise explaining', 'chat'],
        writing: ['Practice writing', 'writing'],
      }[weakest ? weakest.id : 'reading'] as [string, string] | undefined || ['Read a story', 'stories'] as [string, string];
    const speakingTasks = bank().items.filter((it) => it.skill === 'speaking').length;

    const delta = prev && prev.overall && result.overall
      ? bandIndex(result.overall) - bandIndex(prev.overall) : 0;
    const stats = read<Record<string, {a: number; c: number}>>(KEY.items, {});
    const canDo = bank().blueprint.assessed.map((id) => {
      const r = result.skills[id];
      if (!r || !r.band) return '';
      const line = canDoLine(id, r.band);
      if (!line) return '';
      return `<li><b>${esc(skillTitle(id).en)}</b>
        <span class="lv-band" data-band="${bandKey(r.band)}">${bandLabel(r.band)}</span>
        <p>${esc(line.en)}</p>${faLine(line.fa)}</li>`;
    }).join('');
    const strengths = measured.slice()
      .sort((a, b) => bandIndex(b.band) - bandIndex(a.band)).slice(0, 2);
    const growth = measured.slice()
      .sort((a, b) => bandIndex(a.band) - bandIndex(b.band))
      .filter((_x) => !tied).slice(0, 2);
    const confWord = (({high: 'high', medium: 'moderate', low: 'low'} as Record<string, string>)[result.confidence]) || 'moderate';
    const askedLine = result.asked && result.asked < result.total
      ? `${result.right} of ${result.asked} asked correct — ${result.share}% of the whole paper`
      : `${result.right} of ${result.total} correct (${result.share}%)`;

    /* Two different things, kept apart on purpose. `aiNotes` are the model's
       brief signals about this evidence; `proof` is the assessment itself,
       rendered from the answers the server stored for this evaluation. Only an
       evaluation that produced this result is shown - a retake outdates both. */
    const aiSaved = ((): AiRecord | null => {
      const saved = read<AiRecord | null>(AI_KEY, null);
      return saved && saved.at === result.at ? saved : null;
    })();
    const aiPending = ((): {id?: string; at?: string; startedAt?: number} | null => {
      const pending = read<{id?: string; at?: string; startedAt?: number} | null>(AI_PENDING_KEY, null);
      return pending && pending.at === result.at ? pending : null;
    })();
    const aiError = ((): {at?: string; error?: string} | null => {
      const error = read<{at?: string; error?: string} | null>(AI_ERROR_KEY, null);
      return error && error.at === result.at ? error : null;
    })();
    const aiNotes: {id: string; points: string[]}[] = (() => {
      if (!aiSaved || !aiSaved.skills) return [];
      const sk = aiSaved.skills;
      return Object.keys(sk)
        .map((id: string) => ({id: id, points: ((sk[id] || {}).weaknesses || []) as string[]}))
        .filter((x) => x.points.length);
    })();
    const proof = (aiSaved && aiSaved.evidence
      && Array.isArray(aiSaved.evidence.tasks) && aiSaved.evidence.tasks.length)
      ? aiSaved.evidence : null;
    const skillName = (id: string | undefined): string => {
      try { const row = skillTitle(id || ''); return (row && row.en) || String(id || ''); }
      catch { return String(id || ''); }
    };

    const weakItems = Object.entries(stats)
      .filter(([, r]) => r.a >= 2 && r.c / r.a <= 0.5)
      .map(([id]) => bank().items.find((it) => it.id === id))
      .filter((x): x is LevelItem => Boolean(x)).slice(0, 3);

    body().innerHTML = `<div class="lv-wrap">
      <section class="lv-hero" data-band="${bandKey(result.overall)}">
        <div class="lv-eyebrow"><span class="lv-mark">${TICK}</span><span>Report · ${fmtDate(result.at)}${durLabel(result.minutes)} · ${legacy ? 'fixed paper' : `${result.questions} answered`}</span></div>
        <div class="lv-bigband" style="margin-top:4px">
          <div class="lv-disc" aria-hidden="true">${bandLabel(result.overall)}</div>
          <div>
            <b>${esc(bandName(result.overall))}</b>
            <p>${esc(bandCan(result.overall))}</p>
            ${faLine(bandCan(result.overall) ? '' : '')}
          </div>
        </div>
        ${ladder(result.overall)}
        <div class="lv-insight">
          <span><b>Score</b> ${askedLine}</span>
          <span><b>Confidence</b> ${legacy ? 'not recorded' : `${confWord}${result.margin ? ' · ±1 band' : ''}`}</span>
          <span><b>Based on</b> ${measured.length} of ${bank().blueprint.assessed.length} measured skills. Speaking is not assessed.</span>
          ${prev ? `<span><b>Last time</b> ${fmtDate(prev.at)} · ${bandLabel(prev.overall)}${delta
            ? ` (${delta > 0 ? '+' : ''}${delta} band${Math.abs(delta) === 1 ? '' : 's'})` : ' (no change)'}</span>` : ''}
          <span><b>Completed</b> ${legacy ? 'on the earlier fixed paper, before the adaptive route'
            : `${result.completion === 'complete' ? `all ${result.paper} questions in your route` : `${result.questions} of ${result.paper} questions in your route`}${result.completion !== 'complete' ? ' — unanswered questions count as wrong, so the level is provisional' : ''}`}</span>
        </div>
      </section>

      ${aiPending ? `<div class="lv-ai-pending" role="status" aria-live="polite">
        <span class="lv-ai-spin" aria-hidden="true"></span>
        <div>
          <b>AI is reviewing your level check…</b>
          <p>Your questions, answers and the answer key are with the AI evaluator. This can take up to <b>10 minutes</b>. Your result below is saved now; your study plan will update when the review finishes.</p>
          ${faLine('بررسی هوش مصنوعی ممکن است تا ۱۰ دقیقه طول بکشد. نتیجهٔ شما ذخیره شده و برنامهٔ مطالعه پس از پایان بررسی به‌روز می‌شود.')}
        </div>
      </div>` : ''}
      ${aiError ? `<div class="lv-ai-error" role="status">
        <b>AI review could not finish</b>
        <p>${esc(aiError.error || 'The AI service did not answer. Your local result and study plan are still valid.')}</p>
        ${faLine('بررسی هوش مصنوعی کامل نشد؛ نتیجه و برنامهٔ محلی شما معتبر است.')}
      </div>` : ''}

      <div class="lv-routebox">
        <b>How far the paper went</b>
        <div class="lv-route">${routeBar(result.bands || bank().blueprint.bands, (result.bands || []).length - 1)}</div>
        <p>${esc(routeSentence(result))}</p>
        ${faLine(legacy
          ? 'این گزارش پیش از مسیر سازگار است؛ با برگهٔ ثابت قبلی نمره‌دهی شد.'
          : result.stoppedEarly
            ? 'برگه تا جایی بالا رفت که شواهد پشتیبانی کرد؛ سطح‌های بازنشده سنجیده نشده‌اند و ادعا هم نمی‌شوند.'
            : 'برگه تمام مسیر را پیمود چون پاسخ‌ها از بالا رفتن پشتیبانی کرد.')}
      </div>

      <div class="lv-sectiontitle">Skill profile</div>
      <div class="lv-game">${rows}</div>

      ${canDo ? `<div class="lv-sectiontitle">What you can do, at the level you reached</div>
      <ul class="lv-cando">${canDo}</ul>` : ''}

      ${strengths.length ? `<div class="lv-profile">
        <div>
          <h4>Strengths</h4>
          <ul>${strengths.map((x) => `<li>${esc(skillTitle(x.id).en)} — ${bandLabel(x.band)}</li>`).join('')}</ul>
        </div>
        <div>
          <h4>Where growth would help most</h4>
          <ul>${growth.length
            ? growth.map((x) => `<li>${esc(skillTitle(x.id).en)} — ${bandLabel(x.band)}</li>`).join('')
            : '<li>An even profile: no skill is holding the others back.</li>'}</ul>
        </div>
      </div>` : ''}

      ${(aiNotes.length || (aiSaved && aiSaved.summary)) ? `<div class="lv-reliability">
        <b>AI diagnostic signals</b>
        ${aiSaved && aiSaved.summary ? `<p>${esc(String(aiSaved.summary))}</p>` : ''}
        ${aiNotes.length ? `<ul>${aiNotes.slice(0, 4).map((x) => `<li>${esc(skillName(x.id))} — ${esc(x.points[0] as string)}</li>`).join('')}</ul>` : ''}
        <p>Brief signals from one model call about this paper - not an examiner report.
          The evidence below is what the level was actually decided on.</p>
        ${aiSaved ? `<p class="lv-ai-plan-note">Your personalized study plan is ready on Home — <bdi dir="rtl" lang="fa">برنامهٔ مطالعهٔ شخصی شما در خانه آماده است.</bdi></p>` : ''}
      </div>` : ''}

      ${proof ? `<details class="lv-proof">
        <summary>Assessment evidence <span class="lv-proofcount">${(proof.tasks || []).length} items</span></summary>
        <div class="lv-proofbody">
          <ul>${(proof.tasks || []).map((t: {skill?: string; band?: string; task?: string; mark?: string; detail?: string; answer?: string}) => `<li><b>${esc(skillName(t.skill))}${t.band ? ' \u00b7 ' + esc(t.band) : ''}</b>
            ${esc(t.task || '')} <span class="lv-proofmark" data-mark="${esc(t.mark || '')}">${t.mark === 'wrong' ? 'missed' : t.mark === 'correct' ? 'correct' : esc(t.mark || '')}</span>${t.detail ? ' \u00b7 ' + esc(t.detail) : ''}${t.answer ? ` <span class="lv-proofmeta">\u201c${esc(t.answer)}\u201d</span>` : ''}</li>`).join('')}</ul>
          ${(proof.limits || []).length ? `<b class="lv-proofmeta">What this paper could not show</b>
          <ul class="lv-proofmeta">${(proof.limits || []).map((x: string) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          <p class="lv-proofmeta">${esc(proof.note || '')}</p>
        </div>
      </details>` : ''}

      <div class="lv-next" data-band="${bandKey(result.overall)}">
        <h4>Next — <bdi class="fa" lang="fa" dir="rtl">گام بعدی</bdi></h4>
        <div class="lv-actions">
          <button class="lv-btn ghost" data-act="open" data-panel="${advice[1] as string}" data-band="${bandKey(result.overall)}">${advice[0]}</button>
          ${speakingTasks ? '<button class="lv-btn ghost" data-act="practice">Speaking practice</button>' : ''}
          <button class="lv-btn" data-act="certificate">Get certificate</button>
          <button class="lv-btn ghost" data-act="intro">Done</button>
        </div>
      </div>

      ${weakItems.length ? `<div class="lv-reliability">
        <b>Questions you have missed more than once</b>
        <ul>${weakItems.map((it) => `<li>${esc(it.subskill.en)} <span class="lv-band" data-band="${it.band}">${it.band}</span></li>`).join('')}</ul>
        <p>Kept on this device only, to aim the next attempt. Item difficulty is tracked from your own
          answers; it is not a calibrated item bank.</p>
      </div>` : ''}

      <p class="lv-note">${esc(bank().caveat.en)}</p>
      <p class="lv-note">This check is sat once. The report above is the one the path, the
        certificate and the study plan all use.</p>
    </div>`;
  }

  /* ----------------------------------------------------------------- flow */

  function render(): void {
    if (ticker) { clearInterval(ticker); ticker = null; }
    try {
      if (view === 'test') renderTest();
      else if (view === 'writing') renderWriting();
      else if (view === 'practice') renderPractice();
      else if (view === 'result') renderResult();
      else renderIntro();
    } catch (e) {
      /* A paint that throws used to leave the panel half-built, which on a
         phone is a white sheet with nothing on it and no way forward. The
         answers are already written down, so say that and offer the door back
         rather than a dead panel. */
      console.error('level:', e);
      fallbackSheet();
    }
    /* A paint that draws nothing at all leaves the panel as it found it, which
       on the phone is the same empty sheet as a throw. If the paper was meant
       to have questions and the body has none, say so instead of showing a
       blank panel. */
    if (view !== 'practice') {
      const host = body();
      if (host && !host.childElementCount) {
        console.error('level: the panel came out empty (' + view + ')');
        fallbackSheet();
      }
    }
  }

  /* The one door out of a paper that cannot be drawn: the answers are already
     written down, so the learner is told that and offered a way back. */
  function fallbackSheet(): void {
    const host = body();
    if (!host) return;
    host.innerHTML = `<div class="lv-wrap"><section class="lv-hero">
      <div class="lv-eyebrow">Level assessment</div>
      <h2 class="lv-h">This part could not be drawn</h2>
      <p class="lv-sub">Your answers are saved. Open the level check again to carry on where you were.</p>
      ${faLine('پاسخ‌هایت ذخیره شده‌اند. بخش سنجش سطح را دوباره باز کن تا از همان‌جا ادامه دهی.')}
      <div class="lv-actions"><button class="lv-btn" data-act="intro">Back to the start</button></div>
    </section></div>`;
  }

  function prevPart(): void {
    const a = attemptState();
    if (a.part <= 0) return;
    a.part--;
    warned = false;
    saveAttempt(true);
    render();
    body().scrollIntoView({block: 'start'});
  }

  function start(fresh: boolean): void {
    const saved = fresh ? null : read<LevelAttempt | null>(KEY.attempt, null);
    if (resumable(saved)) {
      state = saved;
    } else {
      state = blankAttempt();
      write(KEY.attempt, state);
    }
    view = 'test';
    render();
    body().scrollIntoView({block: 'start'});
  }

  function nextPart(): void {
    const a = attemptState();
    const ids = partIds(bank(), a.part, a);
    const answered = ids.filter((id) => hasAnswer(a, id)).length;
    if (answered < ids.length && !warned) {
      warned = true;
      const hint = body().querySelector('[data-hint]');
      if (hint) hint.innerHTML = `<span class="lv-warn">${ids.length - answered} unanswered — press again</span>`;
      return;
    }
    a.part++;
    warned = false;
    /* The completed core may have earned the next band; the route is asked
       again here, once, rather than page by page. */
    a.bands = route(bank(), a);

    if (a.part >= a.bands.length) {
      view = 'writing';
      saveAttempt(true);
      render();
      body().scrollIntoView({block: 'start'});
      return;
    }
    saveAttempt(true);
    render();
    body().scrollIntoView({block: 'start'});
  }

  function finish(): void {
    const a = attemptState();
    foldSpent(a);
    a.finishedAt = Date.now();
    const result = compute(bank(), a);
    write(KEY.result, result);
    try { window.dispatchEvent(new CustomEvent('fluentify:level-changed')); } catch { /* old browser */ }
    recordItems(result, a);
    recordMisses(a);
    const history = read<{at: string; overall: string; skills: Record<string, string | null>}[]>(KEY.history, []);
    history.unshift({at: result.at || '', overall: result.overall || '',
                     skills: Object.fromEntries(Object.entries(result.skills).map(([k, v]) => [k, v.band]))});
    write(KEY.history, history.slice(0, 12));
    try { localStorage.removeItem(KEY.attempt); } catch (e) { /* private */ }
    state = null;
    view = 'result';
    paintBadge();
    // a placement is what puts the learning path in the header
    ports.pathSync();
    /* Called before the paint so the "up to 10 minutes" message is on screen
       from the first frame, not after the first network round-trip. */
    submitSitting(result, a);
    render();
    body().scrollIntoView({block: 'start'});
    document.dispatchEvent(new CustomEvent('fluentify:level-done', {detail: {at: result.at}}));
  }

  /* The paper is marked here, and this is the one copy of it until the server
     re-marks the same answers: Python stores the level it recomputes, reads the
     evidence with DeepSeek, and attaches the study plan. Nothing on this panel
     waits for it, an install with no account sends its own sync key, and an
     offline phone simply keeps the local result. */
  /* The endpoint is named at the call so the page carries one server url in
     one place, and the offline build can rewrite this one call to a
     rejection (build_apk_ui.py) instead of chasing a variable. */

  function clearAiError(): void {
    try { localStorage.removeItem(AI_ERROR_KEY); } catch { /* private */ }
  }
  function clearAiPending(): void {
    try { localStorage.removeItem(AI_PENDING_KEY); } catch { /* private */ }
  }
  function stopAiPoll(): void {
    if (aiPollTimer) clearTimeout(aiPollTimer);
    aiPollTimer = null;
    aiPollId = '';
  }
  function finishAi(record: AiRecord, at: string): void {
    stopAiPoll();
    write(AI_KEY, record);
    clearAiPending();
    clearAiError();
    if (view === 'result') render();
    document.dispatchEvent(new CustomEvent('fluentify:level-ai', {detail: {at, evaluation: record}}));
  }
  function aiFailed(at: string, message: string): void {
    stopAiPoll();
    clearAiPending();
    write(AI_ERROR_KEY, {at, error: message});
    if (view === 'result') render();
  }
  function pollSitting(id: string, at: string): void {
    if (!id) return;
    if (aiPollId === id && aiPollTimer) return;
    stopAiPoll();
    aiPollId = id;
    const pending = read<{startedAt?: number} | null>(AI_PENDING_KEY, null);
    const deadline = (pending && pending.startedAt ? pending.startedAt : Date.now()) + 10 * 60 * 1000 + 30000;
    const tick = async () => {
      const still = read<{id?: string; at?: string} | null>(AI_PENDING_KEY, null);
      if (!still || still.id !== id) { stopAiPoll(); return; }
      if (Date.now() > deadline) {
        aiFailed(at, 'The AI review is taking longer than 10 minutes. Your local result and study plan are still valid.');
        return;
      }
      try {
        let key = '';
        try { key = ports.deviceKey(); } catch { key = ''; }
        const r = await fetch('/api/v1/intelligence/assessment/sitting/' + encodeURIComponent(id)
          + '?k=' + encodeURIComponent(key), {credentials: 'same-origin'});
        if (r.ok) {
          const data = await r.json();
          const stored = data && data.data ? data.data : null;
          if (stored && stored.status === 'done' && stored.evaluation) {
            finishAi(stored.evaluation as AiRecord, at);
            return;
          }
          if (stored && stored.status === 'failed') {
            aiFailed(at, String(stored.error || 'The AI service did not answer. Your local result and study plan are still valid.'));
            return;
          }
        }
      } catch (e) { /* offline: keep the local result and try again */ }
      aiPollTimer = setTimeout(tick, 8000);
    };
    aiPollTimer = setTimeout(tick, 8000);
  }
  function resumeAiPolling(): void {
    const result = readResult();
    if (!result) return;
    const pending = read<{id?: string; at?: string} | null>(AI_PENDING_KEY, null);
    if (!pending || pending.at !== result.at) return;
    if (pending.id) { pollSitting(pending.id, result.at); return; }
    aiFailed(result.at, AI_START_ERROR);
  }

  async function submitSitting(result: LevelResult, attempt: LevelAttempt): Promise<void> {
    if (typeof fetch !== 'function' || typeof location === 'undefined'
        || location.protocol === 'file:') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      aiFailed(result.at, 'You are offline. Your local result and study plan are saved and will be used.');
      return;
    }
    /* The message is visible immediately; the server answers with the sitting
       id in a moment and the poll below waits up to ten minutes for the AI. */
    write(AI_PENDING_KEY, {id: '', at: result.at, startedAt: Date.now(),
      message: 'The AI is reviewing your level check. This can take up to 10 minutes.'});
    clearAiError();
    const writing: Record<string, string> = {};
    const picks = (attempt.practice && attempt.practice.writing) || {};
    Object.keys(picks).forEach((id) => {
      const text = String((picks[id] || {}).text || '').trim();
      if (text) writing[id] = text;
    });
    let key = '';
    try { key = ports.deviceKey(); } catch { key = ''; }
    try {
      const r = await fetch('/api/v1/intelligence/assessment/sitting', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        credentials: 'same-origin',
        body: JSON.stringify({k: key, result: result, answers: attempt.answers || {},
                              writing: writing}),
      });
      if (!r.ok) {
        aiFailed(result.at, AI_START_ERROR);
        return;
      }
      const data = await r.json();
      const stored = data && data.data ? data.data : null;
      if (!stored) {
        aiFailed(result.at, AI_START_ERROR);
        return;
      }
      if (stored.status === 'done' && stored.evaluation) {
        finishAi(stored.evaluation as AiRecord, result.at);
        return;
      }
      if (stored.status === 'failed') {
        aiFailed(result.at, String(stored.error || 'The AI service did not answer. Your local result and study plan are still valid.'));
        return;
      }
      const id = String(stored.id || '');
      if (!id) {
        aiFailed(result.at, AI_START_ERROR);
        return;
      }
      write(AI_PENDING_KEY, {id, at: result.at, startedAt: Date.now(),
        message: String(stored.message || 'The AI is reviewing your level check. This can take up to 10 minutes.')});
      if (view === 'result') render();
      pollSitting(id, result.at);
    } catch (e) {
      aiFailed(result.at, 'The AI service could not be reached. Your local result and study plan are still valid.');
    }
  }

  function paintBadge(): void {
    const badge = document.getElementById('lvlbadge');
    const result = readResult();
    if (!badge) return;
    if (result && result.overall) {
      badge.textContent = bandKey(result.overall);
      badge.hidden = false;
    } else if (result) {
      badge.textContent = 'PRE';
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  /* ---------------------------------------------------------------- input */

  function markCard(id: string): void {
    const card = document.getElementById('lvq-' + id);
    if (!card) return;
    card.classList.add('answered');
    if (card.querySelector('.lv-tick')) return;
    const head = card.querySelector('.lv-qh');
    if (!head) return;
    const tick = document.createElement('span');
    tick.className = 'lv-tick';
    tick.setAttribute('role', 'img');
    tick.setAttribute('aria-label', 'answered');
    tick.innerHTML = TICK;
    head.append(tick);
  }

  /* A word-ordering answer repaints only its own block: rerendering the round
     would throw the reader back to the top of it. */
  function paintCompose(id: string): void {
    const host = body().querySelector('[data-compose="' + id + '"]');
    if (!host) return;
    const item = bank().items.find((it) => it.id === id);
    if (!item) return;
    const a = attemptState();
    const picked = Array.isArray(a.answers[id]) ? a.answers[id] : [];
    const rest = (item.tokens || []).filter((t) => !picked.includes(t));
    host.innerHTML = `
      <div class="lv-built">${picked.length
        ? picked.map((t, k) => `<button type="button" class="lv-token on" data-pick="${id}" data-k="${k}">${esc(t)}</button>`).join('')
        : '<span class="lv-hintline">Tap the words in order</span>'}</div>
      <div class="lv-pool">${rest.map((t) => `<button type="button" class="lv-token" data-add="${id}" data-token="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
    const card = host.closest('.lv-q');
    if (picked.length) {
      if (card && !card.classList.contains('answered')) {
        card.classList.add('answered');
        const head = card.querySelector('.lv-qh');
        if (head && !head.querySelector('.lv-tick')) {
          const tick = document.createElement('span');
          tick.className = 'lv-tick';
          tick.setAttribute('role', 'img');
          tick.setAttribute('aria-label', 'answered');
          tick.innerHTML = TICK;
          head.append(tick);
        }
      }
    }
    refreshProgress();
  }

  function refreshProgress(): void {
    if (view !== 'test') return;
    const a = attemptState();
    const ids = partIds(bank(), a.part, a);
    const total = ids.length;
    const answered = ids.filter((id) => hasAnswer(a, id)).length;
    const track = body().querySelector('[data-track]');
    const count = body().querySelector('[data-count]');
    const hint = body().querySelector('[data-hint]');
    if (track) (track as HTMLElement).style.width = (total ? Math.round(answered / total * 100) : 0) + '%';
    if (count) count.textContent = `${answered} of ${total} answered`;
    if (hint && !warned) hint.textContent = `${answered} of ${total} in this part`;
  }

  function startTicker(btn: HTMLElement): void {
    const wrap = btn.parentElement;
    if (!wrap) return;
    const out = wrap.querySelector('.lv-timer') as HTMLElement | null;
    if (!out) return;
    const num = out.querySelector('b') as HTMLElement | null;
    if (!num) return;
    if (ticker) clearInterval(ticker);
    tickLeft = 30;
    out.hidden = false;
    btn.classList.add('on');
    const tick = () => {
      num.textContent = tickLeft + 's';
      if (tickLeft-- <= 0) {
        if (ticker) clearInterval(ticker); ticker = null;
        btn.classList.remove('on');
        btn.textContent = 'Run it again';
        num.textContent = 'done';
      }
    };
    tick();
    ticker = setInterval(tick, 1000);
  }

  function bind(): void {
    const wrap = body();
    if (wrap.dataset.ready) return;
    wrap.dataset.ready = '1';

    wrap.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement | null;
      if (!input) return;
      const a = attemptState();
      if (input.matches('input[data-answer]')) {
        const aid = input.dataset.answer as string;
        a.answers[aid] = Number(input.value);
        const card = input.closest('.lv-q');
        if (card) card.querySelectorAll('.lv-opt').forEach((label) => {
          label.classList.toggle('on', label.contains(input));
        });
        markCard(aid);
        saveAttempt();
        refreshProgress();
      } else if (input.matches('input[data-rating]')) {
        const id = input.dataset.rating as string;
        const item = bank().items.find((it) => it.id === id);
        if (!item) return;
        const pract = (a.practice[item.skill] = a.practice[item.skill] || {});
        pract[id] = Object.assign({}, pract[id],
          {rating: Number(input.value)});
        const card = input.closest('.lv-q');
        if (card) card.querySelectorAll('.lv-opt').forEach((label) => {
          label.classList.toggle('on', label.contains(input));
        });
        markCard(id);
        saveAttempt();
      }
    });

    wrap.addEventListener('input', (e) => {
      const a = attemptState();
      const el = e.target as HTMLTextAreaElement | HTMLInputElement | null;
      if (!el) return;
      if (el.matches('[data-typed]')) {
        a.answers[el.dataset.typed as string] = el.value;
        const card = el.closest('.lv-q');
        if (el.value.trim()) { if (card) markCard((card as HTMLElement).id.replace('lvq-', '')); }
        else if (card) {
          card.classList.remove('answered');
          const tick = card.querySelector('.lv-tick');
          if (tick) tick.remove();
        }
        saveAttempt();
        refreshProgress();
      } else if (el.matches('[data-practice]')) {
        const id = el.dataset.practice as string;
        const item = bank().items.find((it) => it.id === id);
        if (!item) return;
        const pract = (a.practice[item.skill] = a.practice[item.skill] || {});
        pract[id] = pract[id] || {}; (pract[id] as {text?: string}).text = el.value;
        saveAttempt();
        /* A marked answer shows its marks while it is written, not after the
           paper is handed in: the point of a rubric is that the learner can
           act on it in the next sentence. */
        if (item.skill === 'writing') {
          const host = wrap.querySelector('[data-mark="' + id + '"]');
          if (host) {
            host.innerHTML = markChips(markWriting(bank(), item, el.value),
                                       (bank().writingScale || {})[item.band] || {words: 30, sentences: 3});
          }
          const written = writingIds(bank()).filter((tid) => {
            const pick = (a.practice.writing || {})[tid] || {};
            return String(pick.text || '').trim().length > 0;
          }).length;
          const count = wrap.querySelector('[data-wcount]');
          if (count) count.textContent = `${written} of ${writingIds(bank()).length} written`;
          const track = wrap.querySelector('[data-wtrack]');
          if (track) {
            (track as HTMLElement).style.width = Math.round(written / writingIds(bank()).length * 100) + '%';
          }
        }
      }
    });

    wrap.addEventListener('click', (e) => {
      const tgt = e.target as HTMLElement | null;
      if (!tgt) return;
      const rec = tgt.closest('[data-rec]') as HTMLElement | null;
      if (rec) {
        const item = bank().items.find((it) => it.id === rec.dataset.rec);
        if (item && item.say) {
          rec.classList.add('on');
          ports.speak(item.say, () => rec.classList.remove('on'));
        }
        return;
      }

      const timerBtn = tgt.closest('[data-timer]') as HTMLElement | null;
      if (timerBtn) { startTicker(timerBtn); return; }

      const add = tgt.closest('[data-add]') as HTMLElement | null;
      if (add) {
        const a = attemptState();
        const id = add.dataset.add as string;
        const cur = Array.isArray(a.answers[id]) ? a.answers[id] : [];
        a.answers[id] = cur.concat(add.dataset.token || '');
        saveAttempt();
        paintCompose(id);
        return;
      }

      const pick = tgt.closest('[data-pick]') as HTMLElement | null;
      if (pick) {
        const a = attemptState();
        const id = pick.dataset.pick as string;
        const cur = Array.isArray(a.answers[id]) ? a.answers[id] : [];
        a.answers[id] = cur.filter((_, k) => k !== Number(pick.dataset.k));
        saveAttempt();
        paintCompose(id);
        return;
      }

      const act = tgt.closest('[data-act]') as HTMLElement | null;
      if (!act) return;
      const kind = act.dataset.act;
      if (kind === 'start') start(false);
      else if (kind === 'restart') start(true);
      else if (kind === 'pause') { saveAttempt(true); view = 'intro'; render(); }
      else if (kind === 'part') nextPart();
      else if (kind === 'prev') prevPart();
      else if (kind === 'finish') finish();
      else if (kind === 'result') { view = 'result'; render(); }
      else if (kind === 'certificate') {
        const result = readResult();
        if (!result) return;
        const band = bank().bands.find((b) => b.id === bandKey(result.overall)) || bank().bands[0] || {id: '', name: {en: '', fa: ''}, can: {en: '', fa: ''}};
        ports.certificate({
          name: ports.profileName() || 'Fluentify learner',
          band: result.overall,
          label: band.name.en,
          labelFa: band.name.fa,
          can: band.can.en,
          at: result.at,
          /* The size of the assessment, not the number this run answered: a
             certificate that says "36 questions" because a part was skipped
             describes the attempt, not the test. */
          questions: result.paper || bank().blueprint.questions || result.total || result.questions,
          answered: result.questions,
          minutes: result.minutes,
          completion: result.completion,
        });
      }
      else if (kind === 'intro') { view = 'intro'; render(); }
      /* The speaking tasks are practice, so they are opened from the report
         rather than forced into the paper. */
      else if (kind === 'practice') {
        view = 'practice'; render(); body().scrollIntoView({block: 'start'});
      }
      else if (kind === 'open') {
        const target = act.dataset.panel;
        /* Writing lives inside this panel, so it is a view change rather than
           a panel switch - toggling here would close the panel the learner is
           standing in. */
        if (target === 'writing') {
          view = 'writing'; render(); body().scrollIntoView({block: 'start'});
          return;
        }
        ports.togglePanel('lvlpanel', 'lvltoggle');
        if (target === 'stories') {
          ports.togglePanel('stpanel', 'stoggle');
          ports.storiesOpenLevel(({A1: 'VE', A2: 'E', B1: 'M', B2: 'H', C1: 'VH'} as Record<string, string>)[act.dataset.band || ''] || 'all');
        } else {
          const map: Record<string, [string, string]> = {grammar: ['gpanel', 'gtoggle'], vocab: ['vpanel', 'vtoggle'],
                       listen: ['lpanel', 'ltoggle'], say: ['fpanel', 'ftoggle']};
          const pair = target ? map[target] : undefined;
          if (pair) ports.togglePanel(pair[0], pair[1]);
        }
      }
    });

    /* Keys for a paper of this length: 1-4 answers the question in focus, or
       the next unanswered one. Ignored while typing. */
    document.addEventListener('keydown', (e) => {
      const panel = document.getElementById('lvlpanel');
      if (view !== 'test' || !panel || !panel.classList.contains('open')) return;
      if ((e.target as HTMLElement | null)?.matches('textarea, input')) return;
      if (!/^[1-4]$/.test(e.key)) return;
      const card = (document.activeElement && document.activeElement.closest('.lv-q')) ||
        wrap.querySelector('.lv-q:not(.answered)');
      if (!card) return;
      const box = card.querySelectorAll('input[data-answer]')[Number(e.key) - 1];
      if (!box) return;
      e.preventDefault();
      (box as HTMLInputElement).checked = true;
      box.dispatchEvent(new Event('change', {bubbles: true}));
      card.scrollIntoView({block: 'nearest'});
    });

    /* The soft keyboard takes half the screen, and the box the learner is
       typing in was left under it: the paper looked empty with only the
       keyboard in view. A box that takes focus brings its own question back
       to the top of the panel, above the keyboard rather than behind it. */
    document.addEventListener('focusin', (e) => {
      const card = (e.target as HTMLElement | null)?.closest && (e.target as HTMLElement).closest('.lv-q');
      if (!card) return;
      setTimeout(() => {
        try { card.scrollIntoView({block: 'start', behavior: 'smooth'}); } catch (err) { /* old WebView */ }
      }, 260);
    });

    /* A throw inside a handler - a tap on an option, a keystroke in a box, a
       tap on the footer - never reaches the paint guard. If it leaves the
       panel with nothing in it, draw the paper again rather than showing a
       blank sheet. Once, so a repeat failure cannot spin. */
    if (!healed) {
      healed = true;
      const heal = () => {
        const panel = document.getElementById('lvlpanel');
        const host = body();
        if (!panel || !panel.classList.contains('open') || !host) return;
        if (host.childElementCount) return;
        console.error('level: the panel was emptied outside a paint');
        try { render(); } catch (err) { fallbackSheet(); }
      };
      window.addEventListener('error', heal);
      window.addEventListener('unhandledrejection', heal);
    }
  }

  async function mount() {
    bind();
    resumeAiPolling();
    if (!bank()) {
      pending ||= ports.loadBank().then((d) => { doc = d; return d; });
      body().innerHTML = `<div class="lv-wrap"><section class="lv-hero">
        <div class="lv-eyebrow">Level assessment</div>
        <h2 class="lv-h">Loading the questions…</h2>
        ${faLine('پرسش‌ها در حال بارگذاری‌اند…')}
      </section></div>`;
      try {
        await pending;
      } catch (e) {
        console.error('level:', e);
        body().innerHTML = `<div class="lv-wrap"><section class="lv-hero">
          <h2 class="lv-h">The assessment could not be loaded</h2>
          <p class="lv-sub">The question bank is missing from this build.</p>
          ${faLine('بانک پرسش‌ها در این نسخه نیست.')}
        </section></div>`;
        pending = null;
        return;
      }
    }
    /* A spent attempt that the account sync restored is dropped here, so the
       panel opens on the cover rather than on the paper it has already been
       given, and the intro can offer a real new check. */
    if (state || read(KEY.attempt, null)) {
      const kept = state || read(KEY.attempt, null);
      if (!resumable(kept)) {
        try { localStorage.removeItem(KEY.attempt); } catch (e) { /* private */ }
        state = null;
      }
    }
    attemptState();
    if (autoStart) { autoStart = false; start(false); return; }
    if (state && state.part >= partCount(bank(), state)) view = 'writing';
    render();
  }

  const api: LevelApi = {
    mount, paintBadge, compute, blankAttempt, paper, partIds, partCount,
    partBand, bandIds, sittingIds, route,
    writingIds, markWriting, writingResult,
    levelFromCorrect, isCorrect, normalize,
    /* Open the first question (or resume the saved attempt) instead of the
       cover. If the bank is still loading, mount consumes the flag when it
       lands, so a cold first tap behaves like a warm one. */
    startCheck() {
      if (!bank()) { autoStart = true; return false; }
      start(false);
      return true;
    },
    reset() {
      try {
        localStorage.removeItem(KEY.result);
        localStorage.removeItem(KEY.attempt);
        localStorage.removeItem(KEY.history);
        localStorage.removeItem(KEY.items);
      } catch { /* private */ }
      state = null; view = 'intro'; paintBadge();
      if (doc && document.getElementById('lvlbody')?.dataset.ready) render();
    },
  };
  return api;
}
