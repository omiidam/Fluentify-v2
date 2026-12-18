'use strict';

/* The AI level-check loop.

   A finished level check is stored as a sitting: the locally scored result,
   the learner's answers and the writing. The questions, the learner's answers
   and the answer key are packed into one system prompt and sent to the shared
   AI gateway. The gateway may think for up to ten minutes, so the HTTP request
   returns at once and the page polls this module for the evaluation.

   The evaluation is stored with a personalized study plan built from the
   section registry the app already has. If the AI gateway is unavailable, the
   local result and the deterministic plan stay valid. */

const fs = require('fs');
const path = require('path');
const config = require('./config');
const { db } = require('./db');
const auth = require('./auth');
const ai = require('./ai');

const BANDS = ['PRE', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const RANK = Object.fromEntries(BANDS.map((b, i) => [b, i]));

/* The same section registry as web/app/src/home/studyPlan.ts. The AI may
   order these sections, but it cannot invent a panel the app does not have. */
const SECTIONS = [
  { id: 'gpanel', title: 'گرامر', skills: ['grammar'], tier: 0 },
  { id: 'vpanel', title: 'واژگان', skills: ['vocabulary'], tier: 0 },
  { id: 'rdpanel', title: 'راهبردهای خواندن', skills: ['reading'], tier: 0 },
  { id: 'lpanel', title: 'شنیداری', skills: ['listening'], tier: 0 },
  { id: 'dpanel', title: 'انگلیسی امروز', skills: ['vocabulary', 'listening'], tier: 0 },
  { id: 'stpanel', title: 'داستان‌های کم‌حجم', skills: ['reading'], tier: 1 },
  { id: 'fpanel', title: 'جمله‌ها', skills: ['grammar', 'writing'], tier: 1 },
  { id: 'bpanel', title: 'کتاب‌ها', skills: ['reading', 'vocabulary'], tier: 2 },
  { id: 'pathpanel', title: 'مسیر یادگیری', skills: [], tier: 0 },
];
const BY_ID = Object.fromEntries(SECTIONS.map((s) => [s.id, s]));
const PATH_ID = 'pathpanel';

const AI_WAIT_MS = 10 * 60 * 1000;
const PROMPT_VERSION = 'level-check-v1';

let bankDoc = null;
function bank() {
  if (!bankDoc) {
    bankDoc = JSON.parse(fs.readFileSync(path.join(config.ROOT, 'level_test.json'), 'utf8'));
  }
  return bankDoc;
}

function safeJson(text, fallback) {
  try { return text ? JSON.parse(text) : fallback; } catch (e) { return fallback; }
}

function normalize(value) {
  return String(value == null ? '' : value)
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, '');
}

function normalizeBand(value) {
  if (value == null) return null;
  const text = String(value).trim().toUpperCase().replace(/[-_\s]+/g, '');
  if (text === 'PRE' || text === 'PREA1') return 'PRE';
  return RANK[text] === undefined ? null : text;
}

function bandFromText(value) {
  const m = String(value || '').match(/\b(PRE-?A1|PRE|A1|A2|B1|B2|C1|C2)\b/i);
  return m ? normalizeBand(m[1]) : null;
}

function compact(value, max) {
  const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

function isCorrect(item, value) {
  if (item.kind === 'mcq' || item.kind === 'error') {
    return typeof value === 'number' && value === item.answer;
  }
  if (item.kind === 'cloze' || item.kind === 'transform' || item.kind === 'order') {
    if (value == null || value === '') return false;
    const given = Array.isArray(value) ? value.join(' ') : String(value);
    const wanted = (item.accept || []).map(normalize);
    return wanted.includes(normalize(given));
  }
  return false;
}

function answerLabel(item, value) {
  if (item.kind === 'mcq' || item.kind === 'error') {
    if (typeof value === 'number' && Array.isArray(item.options) && item.options[value] !== undefined) {
      return item.options[value];
    }
    return value == null ? '' : String(value);
  }
  if (Array.isArray(value)) return value.join(' ');
  return value == null ? '' : String(value);
}

function correctAnswer(item) {
  if (item.kind === 'mcq' || item.kind === 'error') {
    return Array.isArray(item.options) && item.answer !== undefined ? String(item.options[item.answer] || '') : '';
  }
  return (item.accept || []).join(' / ');
}

function collectPayload(result, answers, writing) {
  const b = bank();
  const items = Array.isArray(b.items) ? b.items : [];
  const byId = new Map(items.map((it) => [it.id, it]));
  const answerMap = answers && typeof answers === 'object' ? answers : {};
  const writingMap = writing && typeof writing === 'object' ? writing : {};
  const askedBands = new Set(Array.isArray(result && result.bands) ? result.bands.map(String) : []);
  const bandOrder = new Map(((b.blueprint && b.blueprint.bands) || []).map((band, i) => [band, i]));

  const asked = [];
  const seen = new Set();
  const add = (item) => {
    if (!item || seen.has(item.id)) return;
    seen.add(item.id);
    asked.push(item);
  };
  Object.keys(answerMap).forEach((id) => {
    const item = byId.get(id);
    if (item && item.skill !== 'writing' && item.skill !== 'speaking') add(item);
  });
  items.forEach((item) => {
    if (item.skill === 'writing' || item.skill === 'speaking') return;
    if (askedBands.has(item.band)) add(item);
  });
  asked.sort((a, c) => (bandOrder.get(a.band) ?? 99) - (bandOrder.get(c.band) ?? 99));

  const lines = asked.map((item, index) => {
    const value = answerMap[item.id];
    const given = answerLabel(item, value);
    const key = correctAnswer(item);
    const status = value === undefined || value === '' ? 'unanswered' : (isCorrect(item, value) ? 'correct' : 'wrong');
    let line = `Q${index + 1} [${item.id}] ${item.skill} ${item.band} ${item.kind}`;
    if (item.subskill && item.subskill.en) line += ` | ${compact(item.subskill.en, 60)}`;
    line += `\n  question: ${compact(item.prompt && item.prompt.en, 280)}`;
    if (Array.isArray(item.options) && item.options.length) {
      line += `\n  options: ${item.options.map((option, k) =>
        `${String.fromCharCode(65 + k)}) ${compact(option, 90)}`).join(' | ')}`;
    }
    if (item.passage) line += `\n  passage: ${item.passage}`;
    if (item.say) line += `\n  audio_transcript: ${compact(item.say, 420)}`;
    if (item.stimulus) {
      const st = item.stimulus;
      let text = '';
      if (st.text) text = st.text;
      else if (Array.isArray(st.lines)) text = st.lines.map((l) => `${l.who}: ${l.text}`).join(' / ');
      else if (Array.isArray(st.rows)) text = st.rows.map((row) => row.join(' | ')).join(' / ');
      if (text) line += `\n  stimulus: ${compact(text, 420)}`;
    }
    line += `\n  learner_answer: ${given || '(unanswered)'}`;
    line += `\n  answer_key: ${key || '(rubric)'}`;
    line += `\n  result: ${status}`;
    if (item.why && item.why.en) line += `\n  why: ${compact(item.why.en, 170)}`;
    return { id: item.id, text: line };
  });

  const writingLines = [];
  items.filter((item) => item.skill === 'writing').forEach((item, index) => {
    const text = String(writingMap[item.id] || '').trim();
    if (!text && !askedBands.has(item.band)) return;
    let line = `W${index + 1} [${item.id}] ${item.band} writing`;
    line += `\n  prompt: ${compact(item.prompt && item.prompt.en, 320)}`;
    if (Array.isArray(item.needs) && item.needs.length) {
      line += `\n  rubric: ${compact(item.needs.join(', '), 180)}`;
    }
    line += `\n  answer_key: ${compact((item.why && item.why.en) || 'Rubric: length, sentences, linking and accuracy.', 220)}`;
    line += `\n  learner_text: ${text ? compact(text, 1400) : '(not written)'}`;
    const marks = result && result.skills && result.skills.writing && Array.isArray(result.skills.writing.marks)
      ? result.skills.writing.marks : [];
    const mark = marks.find((m) => m && m.id === item.id);
    if (mark) line += `\n  local_mark: ${mark.points}/${mark.total || 4} points, ${mark.words || 0} words`;
    writingLines.push({ id: item.id, text: line });
  });

  const usedPassages = new Set(asked.filter((item) => item.passage).map((item) => item.passage));
  const passages = (b.passages || []).filter((p) => usedPassages.has(p.id)).map((p) => ({
    id: p.id,
    title: compact(p.title && p.title.en, 120),
    text: compact(p.text && p.text.en, 1900),
  }));

  const skills = {};
  Object.entries(result && result.skills && typeof result.skills === 'object' ? result.skills : {})
    .forEach(([id, row]) => {
      if (!row || typeof row !== 'object') return;
      skills[id] = {
        band: row.band || null,
        right: row.right, total: row.total, asked: row.asked, share: row.share,
      };
    });
  const summary = {
    overall: result && result.overall, at: result && result.at,
    right: result && result.right, total: result && result.total,
    share: result && result.share, confidence: result && result.confidence,
    completion: result && result.completion, minutes: result && result.minutes,
    bands: result && result.bands, route: result && result.route,
    skills,
  };
  return { summary, items: lines, writing: writingLines, passages };
}

function buildSystemPrompt(payload) {
  const lines = [];
  lines.push("You are Fluentify's English level-assessment evaluator.");
  lines.push('Evaluate the learner\'s completed level check using ONLY the questions, the learner\'s answers, and the answer key below.');
  lines.push('Check each answer against the answer key. Be accurate, concise and encouraging.');
  lines.push('Return ONE JSON object and nothing else. No markdown fences, no text before or after.');
  lines.push('JSON shape: {"overall":"Pre-A1|A1|A2|B1|B2|C1","summary":"2-3 sentences","skills":{"grammar":{"band":"A1","strengths":["..."],"weaknesses":["..."],"advice":"..."},...},"evidence":{"tasks":[{"skill":"grammar","band":"A1","task":"...","mark":"correct|wrong|partial|unanswered","detail":"...","answer":"..."}],"limits":["..."],"note":"..."},"study_plan":{"title":"Personalized Study Plan","summary":"...","daily_minutes":20,"focus":["..."],"steps":["..."],"sections":[{"id":"vpanel","reason":"..."}]}}');
  lines.push('Allowed study_plan section ids and titles: ' +
    SECTIONS.map((s) => `"${s.id}" (${s.title})`).join(', ') + '.');
  lines.push('Choose 3 to 6 sections, weakest first, and always finish with "pathpanel". Use only ids from the list.');
  lines.push('Write summary, weaknesses, advice and evidence details in simple English. Keep study plan section titles as listed.');
  lines.push('');
  lines.push('LOCAL RESULT (context only; verify against the answer key):');
  lines.push(JSON.stringify(payload.summary));
  lines.push('');
  if (payload.passages.length) {
    lines.push('READING PASSAGES:');
    payload.passages.forEach((p) => lines.push(`PASSAGE ${p.id} | ${p.title}: ${p.text}`));
    lines.push('');
  }
  lines.push('QUESTIONS, LEARNER ANSWERS, AND ANSWER KEY:');
  payload.items.forEach((item) => lines.push(item.text));
  if (payload.writing.length) {
    lines.push('');
    lines.push('WRITING TASKS:');
    payload.writing.forEach((item) => lines.push(item.text));
  }
  return lines.join('\n');
}

function parseJsonObject(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const fenced = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const tryParse = (value) => {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch (e) { return null; }
  };
  const direct = tryParse(fenced);
  if (direct) return direct;
  const start = fenced.indexOf('{');
  const end = fenced.lastIndexOf('}');
  if (start >= 0 && end > start) return tryParse(fenced.slice(start, end + 1));
  return null;
}

function buildEvaluation(result, parsed, callResult) {
  const local = result && typeof result === 'object' ? result : {};
  const localOverall = normalizeBand(local.overall) || 'A1';
  const replyText = callResult && callResult.reply ? String(callResult.reply) : '';
  const overall = (parsed && (normalizeBand(parsed.overall) || bandFromText(parsed.overall))) || localOverall;
  const summary = parsed && typeof parsed.summary === 'string' && parsed.summary.trim()
    ? parsed.summary.trim().slice(0, 2000)
    : replyText.slice(0, 2000);

  const localSkills = local.skills && typeof local.skills === 'object' ? local.skills : {};
  const aiSkills = parsed && parsed.skills && typeof parsed.skills === 'object' ? parsed.skills : {};
  const skills = {};
  new Set([...Object.keys(localSkills), ...Object.keys(aiSkills)]).forEach((id) => {
    const src = aiSkills[id] && typeof aiSkills[id] === 'object' ? aiSkills[id] : {};
    const localRow = localSkills[id] && typeof localSkills[id] === 'object' ? localSkills[id] : {};
    skills[id] = {
      band: normalizeBand(src.band) || normalizeBand(localRow.band) || null,
      strengths: Array.isArray(src.strengths) ? src.strengths.map(String).filter(Boolean).slice(0, 3) : [],
      weaknesses: Array.isArray(src.weaknesses) ? src.weaknesses.map(String).filter(Boolean).slice(0, 4) : [],
      advice: typeof src.advice === 'string' ? src.advice.slice(0, 600) : '',
    };
  });

  const rawEvidence = parsed && parsed.evidence && typeof parsed.evidence === 'object' ? parsed.evidence : {};
  const tasks = Array.isArray(rawEvidence.tasks) ? rawEvidence.tasks.slice(0, 24).map((task) => {
    const t = task && typeof task === 'object' ? task : {};
    const mark = String(t.mark || '').toLowerCase();
    return {
      skill: String(t.skill || '').slice(0, 40),
      band: String(t.band || '').slice(0, 12),
      task: String(t.task || '').slice(0, 500),
      mark: ['correct', 'wrong', 'partial', 'unanswered'].includes(mark) ? mark : 'partial',
      detail: String(t.detail || '').slice(0, 500),
      answer: String(t.answer || '').slice(0, 220),
    };
  }) : [];
  const limits = Array.isArray(rawEvidence.limits)
    ? rawEvidence.limits.map(String).filter(Boolean).slice(0, 8) : [];
  const note = typeof rawEvidence.note === 'string' ? rawEvidence.note.slice(0, 1200) : '';

  return {
    at: String(local.at || ''),
    overall,
    summary,
    skills,
    evidence: { tasks, limits, note },
    model: (callResult && callResult.model) || '',
    ms: (callResult && callResult.ms) || 0,
    provider: PROMPT_VERSION,
    source: parsed ? 'ai' : 'ai-text',
  };
}

function planSize(rank) {
  return rank <= 1 ? 3 : rank === 2 ? 4 : rank <= 4 ? 5 : 6;
}
function tierCeiling(rank) {
  return rank <= 1 ? 0 : rank >= 4 ? 2 : 1;
}
function deficit(row, levelRank) {
  if (!row || typeof row !== 'object') return null;
  const band = normalizeBand(row.band);
  if (band === null) return null;
  const gap = Math.max(0, levelRank - (RANK[band] ?? 0));
  const share = typeof row.share === 'number' ? row.share : null;
  const short = share !== null && share < 100 ? 100 - share : 0;
  return gap * 2 + short / 50;
}
function deterministicSections(result, level) {
  const rank = RANK[level] ?? 0;
  const size = planSize(rank);
  const ceiling = tierCeiling(rank);
  const skills = result && result.skills && typeof result.skills === 'object' ? result.skills : {};
  const measured = {};
  Object.keys(skills).forEach((name) => {
    const value = deficit(skills[name], rank);
    if (value !== null) measured[name] = value;
  });
  const scored = [];
  SECTIONS.forEach((section, order) => {
    if (section.id === PATH_ID) return;
    if (section.tier > ceiling) return;
    const behind = section.skills.filter((s) => s in measured).map((s) => measured[s]);
    if (!behind.length) return;
    scored.push({ section, score: Math.max(...behind), order });
  });
  scored.sort((a, b) => (b.score - a.score) || (a.order - b.order));
  const chosen = scored.slice(0, Math.max(0, size - 1)).map((row) => row.section);
  chosen.push(BY_ID[PATH_ID]);
  return chosen;
}

/* The AI may choose the order and the reasons. The app still owns the list of
   panels and the CEFR ceiling, so an invalid answer falls back to the same
   deterministic plan the page builds locally. */
function buildStudyPlan(result, aiPlan, sittingId) {
  const level = normalizeBand(result && result.overall) || 'A1';
  const rank = RANK[level] ?? 0;
  const ceiling = tierCeiling(rank);
  let sections = [];
  if (aiPlan && Array.isArray(aiPlan.sections)) {
    const seen = new Set();
    for (const row of aiPlan.sections) {
      const id = row && typeof row === 'object' ? String(row.id || '') : String(row || '');
      const known = BY_ID[id];
      if (!known || seen.has(id) || known.tier > ceiling) continue;
      seen.add(id);
      sections.push(known);
      if (sections.length >= 6) break;
    }
  }
  if (sections.length < 2) sections = deterministicSections(result, level);
  if (!sections.some((s) => s.id === PATH_ID)) {
    const size = planSize(rank);
    if (sections.length >= size) sections = sections.slice(0, size - 1);
    sections.push(BY_ID[PATH_ID]);
  }
  const packed = sections.map((s) => ({ id: s.id, title: s.title }));
  return {
    v: 2,
    type: 'assessment',
    source: 'ai',
    title: 'Personalized Study Plan',
    action: 'start',
    level,
    at: String((result && result.at) || ''),
    created: new Date().toISOString(),
    user: '',
    sections: packed,
    fingerprint: ['assessment', level].concat(packed.map((s) => s.id)).join('|'),
    order: [],
    base: [],
    assessment_id: sittingId || '',
    evaluation_version: PROMPT_VERSION,
  };
}

async function evaluateSitting(id) {
  const row = db.prepare('SELECT * FROM assessment_sittings WHERE id = ?').get(id);
  if (!row) return;
  const started = Date.now();
  try {
    if (!ai.configured()) {
      throw new Error('The AI gateway is not configured. Set the URL and the model in the admin panel.');
    }
    const result = safeJson(row.result_json, {});
    const answers = safeJson(row.answers_json, {});
    const writing = safeJson(row.writing_json, {});
    const payload = collectPayload(result, answers, writing);
    const system = buildSystemPrompt(payload);
    const user = 'Evaluate this level check now. Return only the JSON object.';
    const cfg = ai.settings();
    /* fitMessages keeps the system prompt whole only when it is within half
       of the input budget, so ask for twice the token estimate of the prompt. */
    const needed = Math.ceil((system.length + user.length) / 4);
    const budget = Math.min(32000, Math.max(Number(cfg.input_tokens) || 4000, needed * 2 + 512));
    const callCfg = Object.assign({}, cfg, {
      input_tokens: budget,
      timeout_ms: Math.max(Number(cfg.timeout_ms) || 12000, AI_WAIT_MS),
      temperature: 0.2,
    });
    const callResult = await ai.complete([
      { role: 'system', content: system },
      { role: 'user', content: user },
    ], {
      cfg: callCfg,
      maxTokens: Math.min(8000, Math.max(Number(cfg.max_tokens) || 2000, 3500)),
    });
    const parsed = parseJsonObject(callResult.reply);
    const evaluation = buildEvaluation(result, parsed, callResult);
    const plan = buildStudyPlan(result, parsed && parsed.study_plan, id);
    const now = auth.iso();
    db.prepare(`UPDATE assessment_sittings SET status = 'done', overall = ?, evaluation_json = ?,
      study_plan_json = ?, model = ?, duration_ms = ?, error = '', updated_at = ?, completed_at = ?
      WHERE id = ?`).run(
      String(evaluation.overall || row.overall || ''),
      JSON.stringify(evaluation),
      JSON.stringify(plan),
      String(callResult.model || cfg.model || ''),
      Date.now() - started,
      now, now, id
    );
  } catch (err) {
    const message = String((err && err.message) || err || 'The AI evaluation failed.').slice(0, 1000);
    db.prepare(`UPDATE assessment_sittings SET status = 'failed', error = ?, updated_at = ? WHERE id = ?`)
      .run(message, auth.iso(), id);
    console.error('[assessment]', id, message);
  }
}

function startEvaluation(id) {
  setImmediate(() => { evaluateSitting(id).catch(() => {}); });
}

function findExisting(userId, deviceKey, at) {
  if (!at) return null;
  if (userId) {
    const row = db.prepare(`SELECT * FROM assessment_sittings WHERE user_id = ? AND result_at = ?
      ORDER BY created_at DESC LIMIT 1`).get(userId, at);
    if (row) return row;
  }
  if (deviceKey) {
    const row = db.prepare(`SELECT * FROM assessment_sittings WHERE device_key = ? AND result_at = ?
      ORDER BY created_at DESC LIMIT 1`).get(deviceKey, at);
    if (row) return row;
  }
  return null;
}

function createSitting(input) {
  const result = input && input.result && typeof input.result === 'object' ? input.result : {};
  const at = String(result.at || '');
  const userId = input && input.userId ? String(input.userId) : null;
  const deviceKey = String((input && input.deviceKey) || '').slice(0, 200);
  const existing = findExisting(userId, deviceKey, at);
  if (existing && (existing.status === 'done' || existing.status === 'pending')) {
    return { row: existing, created: false };
  }
  const id = auth.newId('as');
  db.prepare(`INSERT INTO assessment_sittings(id, user_id, device_key, result_at, overall, status,
    result_json, answers_json, writing_json) VALUES (?,?,?,?,?, 'pending', ?,?,?)`).run(
    id, userId, deviceKey, at, String(result.overall || ''),
    JSON.stringify(result),
    JSON.stringify(input && input.answers && typeof input.answers === 'object' ? input.answers : {}),
    JSON.stringify(input && input.writing && typeof input.writing === 'object' ? input.writing : {})
  );
  return { row: db.prepare('SELECT * FROM assessment_sittings WHERE id = ?').get(id), created: true };
}

function publicSitting(row) {
  if (!row) return null;
  const out = {
    id: row.id,
    at: row.result_at,
    overall: row.overall,
    status: row.status,
    pending: row.status === 'pending',
    error: row.error || '',
    model: row.model || '',
    duration_ms: row.duration_ms || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
    completed_at: row.completed_at || null,
    evaluation: row.evaluation_json ? safeJson(row.evaluation_json, null) : null,
    study_plan: row.study_plan_json ? safeJson(row.study_plan_json, null) : null,
  };
  if (row.status === 'pending') {
    out.message = 'The AI is reviewing your level check. This can take up to 10 minutes.';
  }
  return out;
}

function getSittingFor(id, userId, deviceKey) {
  const row = db.prepare('SELECT * FROM assessment_sittings WHERE id = ?').get(String(id || ''));
  if (!row) return null;
  if (row.user_id && userId && row.user_id === userId) return row;
  if (row.device_key && deviceKey && row.device_key === deviceKey) return row;
  if (!row.user_id && !row.device_key) return row;
  return null;
}

function studyPlanFor(input) {
  const row = findExisting(input.userId, input.deviceKey, String(input.at || ''));
  if (!row) return { plan: null, pending: false, status: 'missing' };
  const plan = row.study_plan_json ? safeJson(row.study_plan_json, null) : null;
  if (row.status === 'done' && plan) return { plan, pending: false, status: 'done' };
  if (row.status === 'pending') return { plan: null, pending: true, status: 'pending' };
  return { plan: null, pending: false, status: row.status, error: row.error || '' };
}

function retrySitting(id) {
  const row = db.prepare('SELECT * FROM assessment_sittings WHERE id = ?').get(String(id || ''));
  if (!row) return null;
  db.prepare(`UPDATE assessment_sittings SET status = 'pending', error = '',
    evaluation_json = NULL, study_plan_json = NULL, updated_at = ? WHERE id = ?`).run(auth.iso(), row.id);
  startEvaluation(row.id);
  return db.prepare('SELECT * FROM assessment_sittings WHERE id = ?').get(row.id);
}

function listSittings(limit) {
  const n = Math.min(200, Math.max(1, Number(limit) || 50));
  return db.prepare(`SELECT s.id, s.user_id, s.device_key, s.result_at, s.overall, s.status, s.model,
    s.duration_ms, s.error, s.created_at, s.updated_at, s.completed_at,
    u.username, u.email, u.name
    FROM assessment_sittings s LEFT JOIN users u ON u.id = s.user_id
    ORDER BY s.created_at DESC LIMIT ?`).all(n);
}

function counts() {
  const rows = db.prepare('SELECT status, COUNT(*) AS n FROM assessment_sittings GROUP BY status').all();
  const out = { total: 0, pending: 0, done: 0, failed: 0 };
  rows.forEach((row) => {
    out[row.status] = row.n;
    out.total += row.n;
  });
  return out;
}

function getAdminSitting(id) {
  const row = db.prepare(`SELECT s.*, u.username, u.email, u.name
    FROM assessment_sittings s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?`).get(String(id || ''));
  if (!row) return null;
  return Object.assign(publicSitting(row), {
    username: row.username || '',
    email: row.email || '',
    name: row.name || '',
    device_key: row.device_key || '',
    result: row.result_json ? safeJson(row.result_json, null) : null,
    answers: row.answers_json ? safeJson(row.answers_json, {}) : {},
    writing: row.writing_json ? safeJson(row.writing_json, {}) : {},
  });
}

module.exports = {
  createSitting, startEvaluation, publicSitting, getSittingFor, studyPlanFor,
  retrySitting, listSittings, counts, getAdminSitting,
  /* exported for tests and reuse */
  collectPayload, buildSystemPrompt, buildStudyPlan, parseJsonObject, buildEvaluation,
  normalizeBand, SECTIONS,
};
