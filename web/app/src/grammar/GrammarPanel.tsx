/* The grammar panel, as React components.
 *
 * Same markup and classes as the page's own (.gbtn, .gcard, .gq, .gex, .vbar,
 * .vnode, .gdash, .gref): the stylesheet already styles them, so the panel
 * looks the same as before. What changed is who builds it - React, with keys
 * and no string-built DOM - and that the shelf, the lesson, the drill and the
 * dashboard are one tree over one store, so they cannot disagree.
 *
 * The lesson teaches first: the Persian explanation cards with an example
 * each, then the pattern, the Persian contrast, the common mistakes, and the
 * drill buttons. The full reference (forms, uses, examples) is folded away
 * inside the context part only.
 */
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  LEVEL_NAMES,
  answerMatches,
  noMark,
  norm,
  plain,
  splitForm,
  type GrammarBook,
} from './store';
import { SearchCount, SearchEmpty } from './search';
import { recordExerciseResults } from '../intelligence/exerciseResults';
import type { DrillItem, GrammarTopic, Pair, Stage } from './types';

const LABELS: Record<string, string> = {
  Practice: 'تمرین',
  Exam: 'آزمون',
  Result: 'نتیجه',
  Context: 'کاربرد',
};

const BAND_ORDER = ['PRE', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const KIND_LABEL: Record<string, string> = {
  fix: 'Correct this sentence',
  translate: 'Translate into English',
  order: 'Put the words in order',
  choose: 'Choose the correct sentence',
  gap: '',
};

/* **bold** inside a lesson line, as the old marked() helper drew it. */
export function Marked({ text }: { text: string }) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith('**') && part.endsWith('**')
          ? <b key={i}>{part.slice(2, -2)}</b>
          : <span key={i}>{part}</span>,
      )}
    </>
  );
}

function Fa({ text, cls }: { text: string; cls?: string }) {
  const clsName = cls ? `fa ${cls}` : 'fa';
  return <span className={clsName} dir="rtl" lang="fa">{text}</span>;
}

/* A Persian line that quotes English. Each Latin run is its own left-to-right
   island, so the browser cannot reorder the words around it or drag the
   Persian full stop into the English example. */
const LATIN_RUN = /([A-Za-z][A-Za-z0-9'’.\-/+→]*(?:[ ,/]+[A-Za-z0-9'’.\-/+→]+)*)/g;

function Bi({ text }: { text: string }) {
  const parts = String(text || '').split(LATIN_RUN);
  return (
    <>
      {parts.map((part, i) =>
        i % 2
          ? <bdi key={i} dir="ltr" lang="en">{part}</bdi>
          : <span key={i}>{part}</span>,
      )}
    </>
  );
}

function askPremium(): void {
  try { window.Premium?.open('grammar'); } catch { /* card stays shut */ }
}
const LOCK_SVG = (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4" /><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" /></svg>);

function TopBar({ back, titleEn, titleFa, meta, onBack }: {
  back: string; titleEn: string; titleFa?: string | null; meta?: string | null;
  onBack: () => void;
}) {
  return (
    <div className="stbar vbar">
      <button type="button" className="rdback vback" onClick={onBack}>{'‹ '}{back}</button>
      <div className="vhead">
        <b>{titleEn}</b>
        {titleFa ? <Fa text={titleFa} /> : null}
      </div>
      {meta ? <span className="vlevel">{meta}</span> : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rdsec vnode">
      <div className="rdlabel">
        {title}
        {LABELS[title] ? <Fa text={LABELS[title]!} /> : null}
      </div>
      {children}
    </div>
  );
}

function DashboardCard({ book, onOpen }: { book: GrammarBook; onOpen: (t: GrammarTopic) => void }) {
  // Not memoised on the book alone: the book is one object for the life of
  // the panel, so a memo keyed on it would keep the first paint's numbers
  // (taken before the lessons arrived) forever.
  const d = book.dashboard();
  if (book.isKids() || !d.hasAnything) return null;
  return (
    <div className="gdash">
      {d.due.length ? (
        <div className="gdash-due">
          <span className="gdash-lab">Due for review</span>
          {d.due.map(({ id, topic }) => (
            <button
              key={id}
              type="button"
              className="gdash-chip"
              onClick={() => onOpen(topic)}
            >
              {(topic.gid || '') + ' ' + topic.title_en}
            </button>
          ))}
          {d.dueTotal > 4 ? <span className="gdash-more">{'+' + (d.dueTotal - 4)}</span> : null}
        </div>
      ) : null}
      {d.tags.length ? (
        <div className="gdash-weak">
          {d.tags.map(({ tag, n }) => (
            <div className="gdash-line" key={tag}>
              {'You have missed ' + tag + ' ' + n + (n === 1 ? ' time' : ' times') + ' this week.'}
            </div>
          ))}
        </div>
      ) : null}
      {(d.pctFirst !== null || d.seen7 > 0 || d.seen21 > 0 || d.perLesson) ? (
        <div className="gdash-figs">
          {d.pctFirst !== null ? (
            <div className="gdash-fig">
              <b>{d.pctFirst + '%'}</b>
              <span>first attempt</span>
              <em><Fa text="تلاش اول" /></em>
            </div>
          ) : null}
          {d.seen7 ? (
            <div className="gdash-fig">
              <b>{d.held7 + ' / ' + d.seen7}</b>
              <span>held at 7 days</span>
              <em><Fa text="یادآوری هفتگی" /></em>
            </div>
          ) : null}
          {d.seen21 ? (
            <div className="gdash-fig">
              <b>{d.held21 + ' / ' + d.seen21}</b>
              <span>held at 21 days</span>
              <em><Fa text="یادآوری ۲۱ روزه" /></em>
            </div>
          ) : null}
          {d.perLesson ? (
            <div className="gdash-fig">
              <b>{d.perLesson}</b>
              <span>per lesson</span>
              <em><Fa text="هر درس" /></em>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* A structure row is written "Affirmative: Subject + V1 (add -s / -es)"; the
   reference keeps the name and the formula apart, English and Persian both. */
function RefFormCard({ r, i }: { r: Pair; i: number }) {
  const f = splitForm(r);
  return (
    <div className="gref-form" dir="ltr">
      <div className="gref-formk" dir="ltr" lang="en">
        {f.label || 'Form ' + (i + 1)}
        {f.faLabel ? <em><Fa text={f.faLabel} /></em> : null}
      </div>
      <div className="gref-forme" dir="ltr" lang="en">{f.body}</div>
      {f.faBody ? <Fa text={f.faBody} cls="gref-fat" /> : null}
    </div>
  );
}

function RefStepHead({ n, en, fa }: { n: number; en: string; fa: string }) {
  return (
    <div className="gref-h">
      <span className="gref-n" aria-hidden="true">{n}</span>
      <div className="gref-ht">
        <b>{en}</b>
        <Fa text={fa} cls="gref-htf" />
      </div>
    </div>
  );
}

/** One page of a lesson at a time, with the arrows in the footer. */
function Pager({ at, total, labels, onGo }: {
  at: number; total: number; labels: string[]; onGo: (i: number) => void;
}) {
  return (
    <div className="gacts gpager">
      <button
        type="button"
        className="gstart ghost"
        disabled={at === 0}
        aria-label="The page before"
        onClick={() => onGo(Math.max(0, at - 1))}
      >
        {'\u2039 ' + (at > 0 ? labels[at - 1] : 'Previous')}
      </button>
      <span className="gnote gpager-n" aria-hidden="true">{`${at + 1} / ${total}`}</span>
      <button
        type="button"
        className="gstart ghost"
        disabled={at === total - 1}
        aria-label="The next page"
        onClick={() => onGo(Math.min(total - 1, at + 1))}
      >
        {(at < total - 1 ? labels[at + 1] : 'End') + ' \u203a'}
      </button>
    </div>
  );
}

function LessonView({ book, topic, onStart, onBack }: {
  book: GrammarBook;
  topic: GrammarTopic;
  onStart: (stage: Stage) => void;
  onBack: () => void;
}) {
  const [page, setPage] = useState(0);
  const drill = useMemo(() => book.items(topic, 'practice'), [book, topic]);
  const quick = useMemo(() => book.items(topic, 'quick'), [book, topic]);
  const exam = topic.exam || [];
  const due = book.isDue(topic);
  const meta = [topic.gid, topic.level, (topic.minutes || 3) + ' min']
    .filter(Boolean).join(' · ');
  if (topic.locked) {
    return (<><TopBar back="Grammar" titleEn={topic.title_en} titleFa={topic.title_fa} meta={meta} onBack={onBack} />
      <Section title="Premium"><div className="gex"><div className="gcard">
        <p><b>This lesson is locked for free accounts.</b></p>
        <p className="fa" dir="rtl" lang="fa">این درس برای حساب رایگان قفل است.</p>
        <div className="gacts"><button type="button" className="gstart" onClick={askPremium}>Go Premium</button>
        <button type="button" className="gstart ghost" onClick={onBack}>Back</button></div>
      </div></div></Section></>);
  }
  const pattern = topic.pattern || null;
  const refForms = (topic.structure || []).filter((r) => r && r.en);
  const explainCards = (topic.explain || []).filter((r) => r && r.fa);
  const refWhen = (topic.function || []).filter((r) => r && r.en);
  const refEx = (topic.examples || []).filter((r) => r && r.en);
  const remember = topic.tip?.en ? topic.tip : null;
  const count = [
    refForms.length ? refForms.length + ' forms' : '',
    refWhen.length ? refWhen.length + ' uses' : '',
    refEx.length ? refEx.length + ' examples' : '',
  ].filter(Boolean).join(' · ');
  let stop = 0;
  const nextStop = () => { stop += 1; return stop; };

  /* The lesson is read one part at a time, and the arrows in the footer walk
     it: only the parts a lesson has are pages, so a lesson with no mistakes
     never shows an empty page. */
  const keys = [
    (explainCards.length || refForms.length || refWhen.length || refEx.length || remember) ? 'understand' : '',
    (pattern || topic.tip?.en) ? 'pattern' : '',
    topic.contrast?.en ? 'contrast' : '',
    (topic.mistakes || []).length ? 'mistakes' : '',
    'practice',
  ].filter(Boolean);
  const titles: Record<string, string> = {
    understand: 'Context',
    pattern: 'The pattern',
    contrast: 'Persian contrast',
    mistakes: 'Common mistakes',
    practice: 'Practice',
  };
  const at = Math.max(0, Math.min(page, keys.length - 1));
  const on = (key: string) => keys[at] === key;

  return (
    <>
      <TopBar back="Grammar" titleEn={topic.title_en} titleFa={topic.title_fa} meta={meta} onBack={onBack} />

      {on('understand') ? (
        <Section title="Context">
          {explainCards.length ? (
            <div className="gexp">
              {explainCards.map((r, i) => (
                <div className="gexp-r" key={i}>
                  <p className="gexp-f" dir="rtl" lang="fa"><Bi text={noMark(r.fa)} /></p>
                  {r.example?.en ? (
                    <div className="g-ex">
                      <p className="g-ex-en" dir="ltr" lang="en"><Marked text={r.example.en} /></p>
                      {r.example.fa ? <p className="g-ex-fa" dir="rtl" lang="fa"><Fa text={noMark(r.example.fa)} /></p> : null}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

        <details className="gref vnode">
          <summary className="gref-s">
            <b className="gref-st">Reference</b>
            <span className="gref-sd">forms · uses · examples</span>
          </summary>
          <div className="gref-b">
            {count ? <p className="gref-lead"><b className="gref-count">{count}</b></p> : null}

            {refForms.length ? (
              <div className="gref-step" data-kind="forms">
                <RefStepHead n={nextStop()} en="The forms" fa="ساختارها" />
                <div className="gref-forms">
                  {refForms.map((r, i) => <RefFormCard key={i} r={r} i={i} />)}
                </div>
              </div>
            ) : null}
            {refWhen.length ? (
              <div className="gref-step" data-kind="when">
                <RefStepHead n={nextStop()} en="When to use it" fa="کجا به کار می‌رود" />
                <div className="gref-list-step">
                  {refWhen.map((r, i) => (
                    <div className="gref-row" key={r.en}>
                      <span className="gref-rn">{i + 1}</span>
                      <div className="gref-rb">
                        {r.fa ? <Fa text={noMark(r.fa)} cls="gref-fat" /> : null}
                        <p className="gref-en" dir="ltr" lang="en"><Marked text={r.en} /></p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {refEx.length ? (
              <div className="gref-step" data-kind="examples">
                <RefStepHead n={nextStop()} en="Examples" fa="مثال‌ها" />
                <div className="gref-list-step">
                  {refEx.map((r, i) => (
                    <div className="gref-row" key={r.en}>
                      <span className="gref-rn">{i + 1}</span>
                      <div className="gref-rb">
                        <p className="gref-en gref-quote" dir="ltr" lang="en"><Marked text={r.en} /></p>
                        {r.fa ? <Fa text={noMark(r.fa)} cls="gref-fat" /> : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {remember ? (
              <div className="gref-step" data-kind="tip">
                <RefStepHead n={nextStop()} en="Remember" fa="نکته" />
                <div className="gref-tip">
                  {remember.fa ? <Fa text={noMark(remember.fa)} cls="gref-fat" /> : null}
                  <p className="gref-en" dir="ltr" lang="en"><Marked text={remember.en} /></p>
                </div>
              </div>
            ) : null}
          </div>
        </details>
        </Section>
      ) : null}

      {on('pattern') && (pattern || topic.tip?.en) ? (
        <Section title="The pattern">
          <div className="gpat">
            {pattern ? (
              <>
                <div className="gpat-head">
                  <div className="gpat-rows">
                    {(() => {
                      const enLines = String(pattern.en || '').split('\n').map((s) => s.trim()).filter(Boolean);
                      const faLines = String(pattern.fa || '').split('\n').map((s) => s.trim()).filter(Boolean);
                      const rows = Math.max(enLines.length, faLines.length);
                      return Array.from({ length: rows }, (_, i) => {
                        const e = splitForm({ en: enLines[i] || '' });
                        const f = splitForm({ fa: faLines[i] || '' });
                        return (
                          <div className="gpat-row" key={i}>
                            <div className="gpat-f" dir="ltr" lang="en">
                              {e.label ? <span className="gpat-k">{e.label}</span> : null}
                              <span>{e.body}</span>
                            </div>
                            {faLines[i] ? (
                              <div className="gpat-ff" dir="rtl" lang="fa">
                                {f.faLabel ? <span className="gpat-kf">{f.faLabel}</span> : null}
                                <Bi text={f.faBody} />
                              </div>
                            ) : null}
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
                {pattern.example?.en ? (
                  <div className="g-ex gpat-ex">
                    <p className="g-ex-en" dir="ltr" lang="en"><Marked text={pattern.example.en} /></p>
                    {pattern.example.fa ? <p className="g-ex-fa" dir="rtl" lang="fa"><Fa text={noMark(pattern.example.fa)} /></p> : null}
                  </div>
                ) : null}
              </>
            ) : null}
            {topic.tip?.fa ? (
              <p className="gpat-nf2" dir="rtl" lang="fa"><Bi text={plain(topic.tip.fa)} /></p>
            ) : null}
            {topic.tip?.en ? (
              <p className="gpat-en2" dir="ltr" lang="en">{plain(topic.tip.en)}</p>
            ) : null}
          </div>
        </Section>
      ) : null}

      {on('contrast') && topic.contrast?.en ? (
        <Section title="Persian contrast">
          <div className="gwarn">
            <span className="gwarn-i">{'\u26a0'}</span>
            <div className="gwarn-b">
              {topic.contrast.fa ? <p className="gwarn-f2" dir="rtl" lang="fa">{plain(topic.contrast.fa)}</p> : (
                <p className="gwarn-t" dir="ltr" lang="en">{plain(topic.contrast.en)}</p>
              )}
            </div>
          </div>
          {(topic.contrast.pairs || []).filter((x) => x && x.fa && x.en).length ? (
            <div className="gpairs">
              {(topic.contrast.pairs || []).filter((x) => x && x.fa && x.en).map((x, i) => (
                <div className="gpair" key={i} dir="ltr">
                  <div className="gpair-fa"><Fa text={plain(x.fa)} /></div>
                  {x.literal ? <div className="gpair-x" dir="ltr" lang="en">{'\u2717 ' + plain(x.literal)}</div> : null}
                  <div className="gpair-ok" dir="ltr" lang="en">{'\u2713 ' + plain(x.en)}</div>
                  {x.why?.fa ? (
                    <p className="gpair-yf2" dir="rtl" lang="fa">{plain(x.why.fa)}</p>
                  ) : x.why?.en ? (
                    <p className="gpair-y" dir="ltr" lang="en">{plain(x.why.en)}</p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </Section>
      ) : null}

      {on('mistakes') && (topic.mistakes || []).length ? (
        <Section title="Common mistakes">
          <div className="gmis">
            {(topic.mistakes || []).map((m, i) => (
              <div className="gmis-r" key={i} dir="ltr">
                <div className="gmis-w" dir="ltr" lang="en">{'\u274c ' + m.wrong}</div>
                <div className="gmis-a" dir="ltr" lang="en">{'\u2705 ' + m.right}</div>
                {m.why?.fa ? <p className="gmis-yf"><Fa text={plain(m.why.fa)} /></p> : null}
                {m.why?.en ? (
                  <p className="gmis-y" dir="ltr" lang="en">{plain(m.why.en)}</p>
                ) : null}
                {m.tag ? <span className="gmis-tag">{m.tag}</span> : null}
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {on('practice') ? (
        <Section title="Practice">
        <div className="gex">
          <div className="gacts">
            <button type="button" className="gstart" onClick={() => onStart('practice')}>
              {'\u270f\ufe0f Practice — ' + drill.length + ' items'}
            </button>
            <button type="button" className="gstart ghost" onClick={() => onStart('quick')}>
              {'\u26a1 Quick check — ' + quick.length}
            </button>
            {exam.length ? (
              <button
                type="button"
                className="gstart ghost"
                disabled={!book.unlocked(topic)}
                onClick={book.unlocked(topic) ? () => onStart('exam') : undefined}
              >
                {'🎓 Exam — ' + exam.length + ' questions'}
              </button>
            ) : null}
          </div>
          <div className="gnote">
            {due
              ? 'Due for review today — the quick check books the next one.'
              : 'The quick check comes back at 1, 3, 7 and 21 days. A miss restarts it.'}
          </div>
        </div>
        </Section>
      ) : null}

      {keys.length > 1 ? (
        <Pager at={at} total={keys.length} labels={keys.map((k) => titles[k] ?? k)} onGo={setPage} />
      ) : null}

    </>
  );
}


function BlankQuestion({ text }: { text: string }) {
  const parts = String(text || '').split(/_{2,}/);
  return (
    <div className="gq">
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 ? <span className="gblank" /> : null}
          {part}
        </span>
      ))}
    </div>
  );
}

interface FeedbackState {
  kind: 'warn' | 'ok' | 'no';
  text: string;
}


function DrillView({ book, topic, stage, list, onLesson, onFinish }: {
  book: GrammarBook;
  topic: GrammarTopic;
  stage: Stage;
  list: DrillItem[];
  onLesson: () => void;
  onFinish: (score: number, firstOk: number, started: number) => void;
}) {
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [firstOk, setFirstOk] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [typed, setTyped] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const startedRef = useRef(0);
  if (startedRef.current === 0) startedRef.current = Date.now();

  const total = list.length;
  const q = list[i];
  const label = stage === 'exam' ? 'Exam' : stage === 'quick' ? 'Quick check' : 'Practice';

  if (!q) return null;

  const settle = (ok: boolean, gaveUp: boolean, answer: string) => {
    if (answered) return;
    setAnswered(true);
    const isFirst = !gaveUp;
    if (ok) {
      setScore((s) => s + 1);
      if (isFirst) setFirstOk((f) => f + 1);
    } else if (q.tag) {
      book.noteMiss(q.tag);
    }
    recordExerciseResults({
      exercise_id: 'grammar:' + topic.id,
      question_id: topic.id + ':' + stage + ':' + i + ':' + q.kind,
      topic: topic.title_en || topic.id,
      skill: 'grammar',
      submitted_answer: answer,
      correct: ok,
      difficulty: topic.level || '',
      evaluation: { kind: q.kind, stage, gave_up: gaveUp, index: i },
    });
    if (ok) {
      setFeedback({ kind: 'ok', text: '\u2705 Correct' });
    } else {
      setFeedback({
        kind: 'no',
        text: (gaveUp ? '💡 Answer: ' : '\u274c Not quite — answer: ') + (q.a || []).join(' / ') +
          (q.why?.en ? ' — ' + q.why.en : ''),
      });
    }
  };

  const checkTyped = () => {
    const value = q.kind === 'order'
      ? picked.map((k) => q.chips![k]).join(' ').trim()
      : typed.trim();
    if (!value) {
      setFeedback({
        kind: 'warn',
        text: q.kind === 'order'
          ? 'Put the words in order first. / اول واژه‌ها را بچین.'
          : 'Type an answer first. / اول پاسخ را بنویس.',
      });
      return;
    }
    const ok = answerMatches(norm(value), (q.a || []).map(norm));
    settle(ok, false, value);
  };

  const next = () => {
    const nextI = i + 1;
    if (nextI >= total) {
      onFinish(score, firstOk, startedRef.current);
      return;
    }
    setI(nextI);
    setAnswered(false);
    setFeedback(null);
    setPicked([]);
    setTyped('');
    setChosen(null);
  };

  return (
    <>
      <TopBar back={topic.title_en} titleEn={label + ' · ' + (i + 1) + ' / ' + total} titleFa={topic.title_fa} onBack={onLesson} />
      <Section title={label}>
        <div className="gex">
          <div className="gprogress">
            <i style={{ width: Math.round((i / total) * 100) + '%' }} />
          </div>
          <div className="gcount">{(i + 1) + ' / ' + total}</div>
          <div className="gcard">
            {KIND_LABEL[q.kind] ? <div className="gkind">{KIND_LABEL[q.kind]}</div> : null}

            {q.kind === 'order' && (q.chips || []).length ? (
              <>
                <div className="gorder" role="group" aria-label="Your sentence">
                  {!picked.length ? (
                    <span className="gorder-h">Tap the words in order — واژه‌ها را به ترتیب بزن</span>
                  ) : null}
                  {picked.map((k, at) => (
                    <button
                      key={at}
                      type="button"
                      className="gchip word placed"
                      aria-label={q.chips![k] + ' — tap to take it back'}
                      onClick={() => { if (!answered) setPicked((p) => p.filter((_, x) => x !== at)); }}
                    >
                      {q.chips![k]}
                    </button>
                  ))}
                </div>
                <div className="gchips" role="group" aria-label="Words to put in order">
                  {q.chips!.map((w, k) => {
                    const used = picked.indexOf(k) >= 0;
                    return (
                      <button
                        key={k}
                        type="button"
                        className={'gchip word' + (used ? ' used' : '')}
                        disabled={used || answered}
                        onClick={() => { if (!answered && picked.indexOf(k) < 0) setPicked((p) => [...p, k]); }}
                      >
                        {w}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : q.kind === 'choose' ? (
              <div className="gopts">
                {(q.options || []).slice().sort(() => Math.random() - 0.5).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    className={'gopt' + (chosen === opt ? ' picked' : '')}
                    disabled={answered}
                    onClick={() => {
                      if (answered) return;
                      setChosen(opt);
                      settle(answerMatches(norm(opt), (q.a || []).map(norm)), false, opt);
                    }}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            ) : (
              <>
                {q.kind === 'translate' ? (
                  <div className="gq"><Fa text={q.q?.fa || ''} /></div>
                ) : q.kind === 'gap' ? (
                  <>
                    <BlankQuestion text={q.q?.en || ''} />
                    {q.q?.fa ? <div className="gqfa"><Fa text={q.q.fa} /></div> : null}
                  </>
                ) : (
                  <div className="gq">{q.show || ''}</div>
                )}
                <input
                  className="ginput"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Type the answer… / پاسخ را بنویس…"
                  aria-label="Answer"
                  value={typed}
                  disabled={answered}
                  onChange={(e) => setTyped(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    if (answered) next(); else checkTyped();
                  }}
                />
              </>
            )}

            <div
              className={'gfeedback' + (feedback ? ' ' + feedback.kind : '')}
              role="status"
              hidden={!feedback}
            >
              {feedback?.text || ''}
            </div>

            <div className="gacts">
              {!answered ? (
                <>
                  <button type="button" className="gstart" onClick={checkTyped}>Check</button>
                  <button type="button" className="gskip" onClick={() => settle(false, true, '')}>Show the answer</button>
                </>
              ) : (
                <button type="button" className="gstart" onClick={next} autoFocus>
                  {i + 1 === total ? 'Finish' : 'Next'}
                </button>
              )}
            </div>
          </div>
        </div>
      </Section>
    </>
  );
}


function ResultView({ book, topic, stage, score, total, booked, onLesson, onAgain, onExam }: {
  book: GrammarBook;
  topic: GrammarTopic;
  stage: Stage;
  score: number;
  total: number;
  booked: ReturnType<GrammarBook['schedule']> | null;
  onLesson: () => void;
  onAgain: () => void;
  onExam: () => void;
}) {
  void book;
  const percent = total ? Math.round((score / total) * 100) : 0;
  const perfect = score === total && total > 0;
  const title = stage === 'exam' ? 'Exam result' : stage === 'quick' ? 'Quick check result' : 'Practice result';
  let message = '';
  if (stage === 'quick') {
    const rec = booked?.rec;
    const days = rec ? Math.max(1, Math.round((rec.due - Date.now()) / 864e5)) : 1;
    message = perfect
      ? 'All recalled. Next check in ' + days + (days === 1 ? ' day' : ' days') + '.'
      : 'Not held this time — the lesson comes back tomorrow, and the drill is below.';
  } else if (stage === 'practice') {
    message = perfect
      ? 'Clean run — the exam is unlocked.'
      : 'Every answer has to be right in one run. Try again to open the exam.';
  } else {
    message = percent >= 80
      ? 'Exam complete — a strong result.'
      : 'Exam complete. Read the lesson again, then run the practice.';
  }
  return (
    <>
      <TopBar back={topic.title_en} titleEn={title} titleFa={topic.title_fa} meta={score + ' / ' + total} onBack={onLesson} />
      <Section title="Result">
        <div className="gex">
          <div className="gcard gres">
            <div className="gscore">{score + ' / ' + total}</div>
            <div className="gpercent">{percent + '%'}</div>
            <div className="gresultmsg">{message}</div>
            <div className="gacts">
              <button type="button" className="gstart ghost" onClick={onAgain}>Try again</button>
              <button type="button" className="gstart ghost" onClick={onLesson}>Back to the lesson</button>
              {stage === 'practice' && perfect && (topic.exam || []).length ? (
                <button type="button" className="gstart" onClick={onExam}>{'🎓 Start the exam'}</button>
              ) : null}
            </div>
          </div>
        </div>
      </Section>
    </>
  );
}

export type GrammarRoute =
  | { kind: 'shelf' }
  | { kind: 'lesson'; topic: GrammarTopic }
  | { kind: 'drill'; topic: GrammarTopic; stage: Stage; list: DrillItem[]; run: number }
  | { kind: 'result'; topic: GrammarTopic; stage: Stage; score: number; total: number; booked: ReturnType<GrammarBook['schedule']> | null; run: number };

export function GrammarPanel({ book, route, setRoute }: {
  book: GrammarBook;
  route: GrammarRoute;
  setRoute: (r: GrammarRoute) => void;
}) {
  useSyncExternalStore(book.subscribe, book.snapshotVersion, book.snapshotVersion);
  /* Which band the shelf is on. It lives here, above the routes, so a lesson
     opened from B1 comes back to B1 and not to the first page. */
  const [bandAt, setBandAt] = useState(0);

  const start = (topic: GrammarTopic, stage: Stage) => {
    if (book.isKids()) {
      document.dispatchEvent(new CustomEvent('fluentify:grammar-kids', {
        detail:
          stage === 'exam'
            ? topic.exam_en || topic.title_en + ' exam'
            : topic.practice_en || topic.title_en + ' exercises',
      } as CustomEventInit));
      return;
    }
    const list = book.stageList(topic, stage);
    if (!list.length) return;
    setRoute({ kind: 'drill', topic, stage, list, run: Date.now() });
  };

  if (route.kind === 'lesson') {
    return (
      <>
        <div id="gdash" className="gdash-host">
          <DashboardCard book={book} onOpen={(t) => setRoute({ kind: 'lesson', topic: t })} />
        </div>
        <LessonView
          key={route.topic.id}
          book={book}
          topic={route.topic}
          onStart={(stage) => start(route.topic, stage)}
          onBack={() => setRoute({ kind: 'shelf' })}
        />
      </>
    );
  }

  if (route.kind === 'drill') {
    return (
      <DrillView
        key={route.run}
        book={book}
        topic={route.topic}
        stage={route.stage}
        list={route.list}
        onLesson={() => setRoute({ kind: 'lesson', topic: route.topic })}
        onFinish={(score, firstOk, started) => {
          const booked = book.finishRun(route.topic, route.stage, score, route.list.length, firstOk, started);
          setRoute({ kind: 'result', topic: route.topic, stage: route.stage, score, total: route.list.length, booked, run: Date.now() });
        }}
      />
    );
  }

  if (route.kind === 'result') {
    return (
      <ResultView
        book={book}
        topic={route.topic}
        stage={route.stage}
        score={route.score}
        total={route.total}
        booked={route.booked}
        onLesson={() => setRoute({ kind: 'lesson', topic: route.topic })}
        onAgain={() => start(route.topic, route.stage)}
        onExam={() => start(route.topic, 'exam')}
      />
    );
  }

  return (
    <Shelf
      book={book}
      at={bandAt}
      onGo={setBandAt}
      onOpen={(t) => setRoute({ kind: 'lesson', topic: t })}
      onStart={(t, stage) => start(t, stage)}
    />
  );
}

/** The shelf: one CEFR band per page, and the arrows walk the bands. */
function Shelf({ book, at, onGo, onOpen, onStart }: {
  book: GrammarBook;
  at: number;
  onGo: (i: number) => void;
  onOpen: (t: GrammarTopic) => void;
  onStart: (t: GrammarTopic, stage: Stage) => void;
}) {
  const topics = book.topicList();
  const groups = new Map<string, GrammarTopic[]>();
  for (const t of topics) {
    const lv = t.level || 'other';
    if (!groups.has(lv)) groups.set(lv, []);
    groups.get(lv)!.push(t);
  }
  /* Only bands that still hold a shown lesson are pages, so a search that
     empties a band never leaves an empty page behind. */
  const levels = [...groups.keys()]
    .sort((a, b) => {
      const ia = BAND_ORDER.indexOf(a);
      const ib = BAND_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    })
    .filter((lv) => (groups.get(lv) || []).some((t) => book.shown(t)));
  const page = Math.max(0, Math.min(at, levels.length - 1));
  const lv = levels[page] ?? '';
  const rows = (groups.get(lv) || []).filter((t) => book.shown(t));
  const band = LEVEL_NAMES[lv];
  const shownCount = topics.filter((t) => book.shown(t)).length;
  return (
    <>
      <div id="gdash" className="gdash-host">
        <DashboardCard book={book} onOpen={onOpen} />
      </div>
      <SearchCount book={book} shownCount={shownCount} totalCount={topics.length} />
      <div className="domains" id="gtopics">
        {rows.length ? (
          <div className="glevel" key={lv}>
            <div className="glevel-head">
              <b>{lv === 'PRE' ? 'Pre-A1' : lv}</b>
              {lv !== 'PRE' && band ? <span>{'· ' + band[0]}</span> : null}
              {band ? <span className="fa">{band[1]}</span> : null}
              <span className="count">{rows.length}</span>
            </div>
            <div className="gtopic">
              {rows.map((t) => {
                const n = book.count(t);
                const open = book.examUnlocked(t);
                return (
                  <div className={'gbtn' + (t.locked ? ' is-locked' : '')} data-topic={t.id} data-level={lv} key={t.id} {...(t.locked ? { 'data-locked': 'true' } : {})}>
                    <button
                      type="button"
                      className="gmain"
                      title={t.title_en + ' — ' + t.title_fa}
                      aria-label={t.locked ? `${t.title_en} — Premium` : t.title_en}
                      onClick={() => { if (t.locked) { askPremium(); return; } onOpen(t); }}
                    >
                      <span className="gb-top">
                        <span className="gb-lv">{lv === 'PRE' ? 'Pre-A1' : lv}</span>
                        {t.locked ? (<span className="lockbadge" aria-hidden="true">{LOCK_SVG}<span>Premium</span></span>) : (<span className="gb-open">{'\u203a'}</span>)}
                      </span>
                      <span className="gb-t">{t.title_en}</span>
                      <span className="fa gb-fa">{t.title_fa}</span>
                      {t.locked ? <span className="fa">{'\u0642\u0641\u0644 \u0627\u0633\u062a'}</span> : null}
                    </button>
                    <div className="gacts" data-nosearch="1">
                      <button
                        type="button"
                        className="go"
                        title={n + ' practice questions — ' + t.title_en}
                        aria-label={'Practice ' + t.title_en}
                        onClick={() => { if (t.locked) { askPremium(); return; } onStart(t, 'practice'); }}
                      >
                        {'Practice ' + n}
                      </button>
                      <button
                        type="button"
                        className={'go exam' + (open ? '' : ' locked')}
                        title={
                          open
                            ? (t.exam_n || 0) + ' exam questions — ' + t.title_en
                            : (t.exam_n || 0) + ' exam questions (locked — finish the practice first)'
                        }
                        aria-label={'Exam ' + t.title_en}
                        onClick={() => { if (t.locked) { askPremium(); return; } onStart(t, open ? 'exam' : 'practice'); }}
                      >
                        {'Exam ' + (t.exam_n || 0)}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
      {levels.length > 1 ? (
        <Pager at={page} total={levels.length} labels={levels} onGo={onGo} />
      ) : null}
      <SearchEmpty book={book} />
    </>
  );
}
