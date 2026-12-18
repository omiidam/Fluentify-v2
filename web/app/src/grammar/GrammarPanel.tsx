/* The grammar panel, as React components.
 *
 * Same markup and classes as the page's own (.gbtn, .gcard, .gq, .gex, .vbar,
 * .vnode, .gdash, .gref): the stylesheet already styles them, so the panel
 * looks the same as before. What changed is who builds it - React, with keys
 * and no string-built DOM - and that the shelf, the lesson, the drill and the
 * dashboard are one tree over one store, so they cannot disagree.
 *
 * The lesson teaches first: the scene, the pattern, the Persian contrast,
 * the common mistakes, then the drill buttons. The full reference (forms,
 * uses, examples) is folded away inside the In context part only.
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
import type { DrillItem, GrammarTopic, Pair, Stage } from './types';

const LABELS: Record<string, string> = {
  Structure: 'ساختار',
  'How it works': 'چطور کار می‌کند',
  'When to use it': 'کجا به کار می‌رود',
  Examples: 'نمونه‌ها',
  Remember: 'یادت باشد',
  Practice: 'تمرین',
  Exam: 'آزمون',
  Result: 'نتیجه',
  'In context': 'در بافت',
  'The pattern': 'الگو',
  'Persian contrast': 'تفاوت با فارسی',
  'Common mistakes': 'اشتباه‌های رایج',
  Premium: 'ویژه',
  'Quick check': 'بررسی سریع',
};

const KIND_LABEL: Record<string, string> = {
  fix: 'این جمله را درست کن / Correct this sentence',
  translate: 'به انگلیسی ترجمه کن / Translate into English',
  order: 'واژه‌ها را به ترتیب بچین / Put the words in order',
  choose: 'جملهٔ درست را انتخاب کن / Choose the correct sentence',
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
        {titleFa ? <Fa text={titleFa} cls="vhead-fa" /> : null}
        <b className="rden">{titleEn}</b>
      </div>
      {meta ? <span className="vlevel">{meta}</span> : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rdsec vnode">
      <div className="rdlabel">
        {LABELS[title] ? <Fa text={LABELS[title]!} cls="rdlabel-fa" /> : null}
        <span className="rden">{title}</span>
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
          <span className="gdash-lab"><Fa text="برای مرور" /> <span className="rden">Due for review</span></span>
          {d.due.map(({ id, topic }) => (
            <button
              key={id}
              type="button"
              className="gdash-chip"
              onClick={() => onOpen(topic)}
            >
              {(topic.gid || '') + ' '}<Fa text={topic.title_fa} /> <span className="rden">{topic.title_en}</span>
            </button>
          ))}
          {d.dueTotal > 4 ? <span className="gdash-more">{'+' + (d.dueTotal - 4)}</span> : null}
        </div>
      ) : null}
      {d.tags.length ? (
        <div className="gdash-weak">
          {d.tags.map(({ tag, n }) => (
            <div className="gdash-line" key={tag}>
              <Fa text={'این هفته ' + n + ' بار «' + tag + '» را از دست دادی.'} />
              <span className="rden">{' · You have missed ' + tag + ' ' + n + (n === 1 ? ' time' : ' times') + ' this week.'}</span>
            </div>
          ))}
        </div>
      ) : null}
      {(d.pctFirst !== null || d.seen7 > 0 || d.seen21 > 0 || d.perLesson) ? (
        <div className="gdash-figs">
          {d.pctFirst !== null ? (
            <div className="gdash-fig">
              <b>{d.pctFirst + '%'}</b>
              <em><Fa text="تلاش اول" /></em>
              <span className="rden">first attempt</span>
            </div>
          ) : null}
          {d.seen7 ? (
            <div className="gdash-fig">
              <b>{d.held7 + ' / ' + d.seen7}</b>
              <em><Fa text="یادآوری هفتگی" /></em>
              <span className="rden">held at 7 days</span>
            </div>
          ) : null}
          {d.seen21 ? (
            <div className="gdash-fig">
              <b>{d.held21 + ' / ' + d.seen21}</b>
              <em><Fa text="یادآوری ۲۱ روزه" /></em>
              <span className="rden">held at 21 days</span>
            </div>
          ) : null}
          {d.perLesson ? (
            <div className="gdash-fig">
              <b>{d.perLesson}</b>
              <em><Fa text="هر درس" /></em>
              <span className="rden">per lesson</span>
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
    <div className="gref-form">
      <div className="gref-formk">
        {f.faLabel ? <em><Fa text={f.faLabel} cls="gref-formk-fa" /></em> : null}
        <span className="rden" dir="ltr" lang="en">{f.label || 'Form ' + (i + 1)}</span>
      </div>
      {f.faBody ? <Fa text={f.faBody} cls="gref-fat" /> : null}
      <div className="gref-forme rden" dir="ltr" lang="en">{f.body}</div>
    </div>
  );
}

function RefStepHead({ n, en, fa }: { n: number; en: string; fa: string }) {
  return (
    <div className="gref-h">
      <span className="gref-n" aria-hidden="true">{n}</span>
      <div className="gref-ht">
        <Fa text={fa} cls="gref-htf" />
        <b className="rden">{en}</b>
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
        aria-label="صفحهٔ قبل / The page before"
        onClick={() => onGo(Math.max(0, at - 1))}
      >
        {'\u2039 ' + (at > 0 ? labels[at - 1] : 'قبلی / Previous')}
      </button>
      <span className="gnote gpager-n" aria-hidden="true">{`${at + 1} / ${total}`}</span>
      <button
        type="button"
        className="gstart ghost"
        disabled={at === total - 1}
        aria-label="صفحهٔ بعد / The next page"
        onClick={() => onGo(Math.min(total - 1, at + 1))}
      >
        {(at < total - 1 ? labels[at + 1] : 'پایان / End') + ' \u203a'}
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
  const meta = [topic.gid, topic.level, (topic.minutes || 3) + ' دقیقه / min']
    .filter(Boolean).join(' · ');
  if (topic.locked) {
    return (<><TopBar back="دستور زبان / Grammar" titleEn={topic.title_en} titleFa={topic.title_fa} meta={meta} onBack={onBack} />
      <Section title="Premium"><div className="gex"><div className="gcard">
        <p className="fa" dir="rtl" lang="fa">این درس برای حساب رایگان قفل است.</p>
        <p className="rden"><b>This lesson is locked for free accounts.</b></p>
        <div className="gacts"><button type="button" className="gstart" onClick={askPremium}>ارتقا به ویژه / Go Premium</button>
        <button type="button" className="gstart ghost" onClick={onBack}>بازگشت / Back</button></div>
      </div></div></Section></>);
  }
  const pattern = (topic.structure || [])[0];
  const refForms = (topic.structure || []).filter((r) => r && r.en);
  const refHow = (topic.explain || []).filter((r) => r && r.en);
  const refWhen = (topic.function || []).filter((r) => r && r.en);
  const refEx = (topic.examples || []).filter((r) => r && r.en);
  const remember = topic.tip?.en ? topic.tip : null;
  const count = [
    refForms.length ? refForms.length + ' ساختار' : '',
    refWhen.length ? refWhen.length + ' کاربرد' : '',
    refEx.length ? refEx.length + ' نمونه' : '',
  ].filter(Boolean).join(' · ') + (refForms.length || refWhen.length || refEx.length
    ? ' / ' + [
      refForms.length ? refForms.length + ' forms' : '',
      refWhen.length ? refWhen.length + ' uses' : '',
      refEx.length ? refEx.length + ' examples' : '',
    ].filter(Boolean).join(' · ')
    : '');
  let stop = 0;
  const nextStop = () => { stop += 1; return stop; };

  /* The lesson is read one part at a time, and the arrows in the footer walk
     it: only the parts a lesson has are pages, so a lesson with no mistakes
     never shows an empty page. */
  const keys = [
    (topic.scene?.en || (topic.context || []).length) ? 'context' : '',
    (pattern || topic.tip?.en) ? 'pattern' : '',
    topic.contrast?.en ? 'contrast' : '',
    (topic.mistakes || []).length ? 'mistakes' : '',
    'practice',
  ].filter(Boolean);
  const titles: Record<string, string> = {
    context: 'در بافت / In context',
    pattern: 'الگو / The pattern',
    contrast: 'تفاوت با فارسی / Persian contrast',
    mistakes: 'اشتباه‌های رایج / Common mistakes',
    practice: 'تمرین / Practice',
  };
  const at = Math.max(0, Math.min(page, keys.length - 1));
  const on = (key: string) => keys[at] === key;

  return (
    <>
      <TopBar back="دستور زبان / Grammar" titleEn={topic.title_en} titleFa={topic.title_fa} meta={meta} onBack={onBack} />

      {on('context') && (topic.scene?.en || (topic.context || []).length) ? (
        <Section title="In context">
          <div className="gctx">
            {topic.scene?.en ? (
              <>
                {topic.scene.fa ? <p className="gctx-scenef"><Fa text={plain(topic.scene.fa)} /></p> : null}
                <p className="gctx-scene rden" dir="ltr" lang="en">{plain(topic.scene.en)}</p>
              </>
            ) : null}
            {(topic.context || []).slice(0, 3).map((c, i) => (
              <div className="gctx-r" key={i}>
                {c.fa ? <p className="gctx-f"><Fa text={plain(c.fa)} /></p> : null}
                <p className="gctx-s rden" dir="ltr" lang="en">{plain(c.en)}</p>
              </div>
            ))}
          </div>
        <details className="gref vnode">
          <summary className="gref-s">
            <b className="gref-st"><Fa text="مرجع" /> <span className="rden">Reference</span></b>
            <span className="gref-sd">ساختارها · کاربردها · نمونه‌ها / forms · uses · examples</span>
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
            {refHow.length ? (
              <div className="gref-step" data-kind="how">
                <RefStepHead n={nextStop()} en="How it is built" fa="چطور ساخته می‌شود" />
                <div className="gref-list-step">
                  {refHow.map((r) => (
                    <div className="gref-row" key={r.en}>
                      <span className="gref-rn" />
                      <div className="gref-rb">
                        {r.fa ? <p className="gref-fat2" dir="rtl" lang="fa"><Bi text={noMark(r.fa)} /></p> : null}
                        <p className="gref-en gref-ex rden" dir="ltr" lang="en"><Marked text={r.en} /></p>
                      </div>
                    </div>
                  ))}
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
                        <p className="gref-en rden" dir="ltr" lang="en"><Marked text={r.en} /></p>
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
                        {r.fa ? <Fa text={noMark(r.fa)} cls="gref-fat" /> : null}
                        <p className="gref-en gref-quote rden" dir="ltr" lang="en"><Marked text={r.en} /></p>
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
                  <p className="gref-en rden" dir="ltr" lang="en"><Marked text={remember.en} /></p>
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
            {pattern ? (() => {
              const head = splitForm(pattern);
              /* Name the form before the formula: "Subject + V1" alone does
                 not say whether it is the affirmative, the negative or the
                 question, and every lesson starts from a different one. */
              return (
                <div className="gpat-head">
                  {head.label || head.faLabel ? (
                    <div className="gpat-lab">
                      {head.faLabel ? <em dir="rtl" lang="fa"><Fa text={head.faLabel} /></em> : null}
                      {head.label ? <span className="rden" dir="ltr" lang="en">{head.label}</span> : null}
                    </div>
                  ) : null}
                  {head.faBody ? <div className="gpat-ff"><Fa text={head.faBody} /></div> : null}
                  <div className="gpat-f rden" dir="ltr" lang="en">{head.body}</div>
                </div>
              );
            })() : null}
            {topic.tip?.fa ? (
              <p className="gpat-nf2" dir="rtl" lang="fa"><Bi text={plain(topic.tip.fa)} /></p>
            ) : null}
            {topic.tip?.en ? (
              <p className="gpat-en2 rden" dir="ltr" lang="en">{plain(topic.tip.en)}</p>
            ) : null}
          </div>
        </Section>
      ) : null}

      {on('contrast') && topic.contrast?.en ? (
        <Section title="Persian contrast">
          <div className="gwarn">
            <span className="gwarn-i">{'\u26a0'}</span>
            <div className="gwarn-b">
              {topic.contrast.fa ? <p className="gwarn-f2" dir="rtl" lang="fa">{plain(topic.contrast.fa)}</p> : null}
              {topic.contrast.en ? <p className="gwarn-t rden" dir="ltr" lang="en">{plain(topic.contrast.en)}</p> : null}
            </div>
          </div>
          {(topic.contrast.pairs || []).filter((x) => x && x.fa && x.en).length ? (
            <div className="gpairs">
              {(topic.contrast.pairs || []).filter((x) => x && x.fa && x.en).map((x, i) => (
                <div className="gpair" key={i} dir="ltr">
                  <div className="gpair-fa"><Fa text={plain(x.fa)} /></div>
                  {x.why?.fa ? (
                    <p className="gpair-yf2" dir="rtl" lang="fa">{plain(x.why.fa)}</p>
                  ) : null}
                  {x.literal ? <div className="gpair-x" dir="ltr" lang="en">{'\u2717 ' + plain(x.literal)}</div> : null}
                  <div className="gpair-ok rden" dir="ltr" lang="en">{'\u2713 ' + plain(x.en)}</div>
                  {x.why?.en ? (
                    <p className="gpair-y rden" dir="ltr" lang="en">{plain(x.why.en)}</p>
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
                {m.why?.fa || m.why?.en ? (
                  <>
                    {m.why.fa ? <p className="gmis-yf"><Fa text={plain(m.why.fa)} /></p> : null}
                    {m.why.en ? <p className="gmis-y rden" dir="ltr" lang="en">{plain(m.why.en)}</p> : null}
                  </>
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
              {'\u270f\ufe0f تمرین — ' + drill.length + ' مورد / Practice — ' + drill.length + ' items'}
            </button>
            <button type="button" className="gstart ghost" onClick={() => onStart('quick')}>
              {'\u26a1 بررسی سریع — ' + quick.length + ' / Quick check — ' + quick.length}
            </button>
            {exam.length ? (
              <button
                type="button"
                className="gstart ghost"
                disabled={!book.unlocked(topic)}
                onClick={book.unlocked(topic) ? () => onStart('exam') : undefined}
              >
                {'🎓 آزمون — ' + exam.length + ' پرسش / Exam — ' + exam.length + ' questions'}
              </button>
            ) : null}
          </div>
          <div className="gnote">
            {due
              ? 'برای امروز مرور لازم است — بررسی سریع بعدی را ثبت می‌کند. / Due for review today — the quick check books the next one.'
              : 'بررسی سریع در روزهای ۱، ۳، ۷ و ۲۱ برمی‌گردد. یک غلط آن را از نو شروع می‌کند. / The quick check comes back at 1, 3, 7 and 21 days. A miss restarts it.'}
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
  const labelEn = stage === 'exam' ? 'Exam' : stage === 'quick' ? 'Quick check' : 'Practice';
  const labelFa = stage === 'exam' ? 'آزمون' : stage === 'quick' ? 'بررسی سریع' : 'تمرین';

  if (!q) return null;

  const settle = (ok: boolean, gaveUp: boolean) => {
    if (answered) return;
    setAnswered(true);
    const isFirst = !gaveUp;
    if (ok) {
      setScore((s) => s + 1);
      if (isFirst) setFirstOk((f) => f + 1);
    } else if (q.tag) {
      book.noteMiss(q.tag);
    }
    if (ok) {
      setFeedback({ kind: 'ok', text: '\u2705 درست / Correct' });
    } else {
      setFeedback({
        kind: 'no',
        text: (gaveUp ? '💡 پاسخ: ' : '\u274c کامل نه — پاسخ: ') + (q.a || []).join(' / ') +
          (q.why?.fa ? ' — ' + q.why.fa : '') + (q.why?.en ? ' / ' + q.why.en : ''),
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
          ? 'اول واژه‌ها را بچین. / Put the words in order first.'
          : 'اول پاسخ را بنویس. / Type an answer first.',
      });
      return;
    }
    const ok = answerMatches(norm(value), (q.a || []).map(norm));
    settle(ok, false);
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
      <TopBar back={topic.title_fa + ' / ' + topic.title_en}
        titleFa={labelFa + ' · ' + (i + 1) + ' / ' + total}
        titleEn={labelEn + ' · ' + (i + 1) + ' / ' + total} onBack={onLesson} />
      <Section title={labelEn}>
        <div className="gex">
          <div className="gprogress">
            <i style={{ width: Math.round((i / total) * 100) + '%' }} />
          </div>
          <div className="gcount">{(i + 1) + ' / ' + total}</div>
          <div className="gcard">
            {KIND_LABEL[q.kind] ? <div className="gkind">{KIND_LABEL[q.kind]}</div> : null}

            {q.kind === 'order' && (q.chips || []).length ? (
              <>
                <div className="gorder" role="group" aria-label="جملهٔ تو / Your sentence">
                  {!picked.length ? (
                    <span className="gorder-h">واژه‌ها را به ترتیب بزن / Tap the words in order</span>
                  ) : null}
                  {picked.map((k, at) => (
                    <button
                      key={at}
                      type="button"
                      className="gchip word placed"
                      aria-label={q.chips![k] + ' — برای برگرداندن بزن / tap to take it back'}
                      onClick={() => { if (!answered) setPicked((p) => p.filter((_, x) => x !== at)); }}
                    >
                      {q.chips![k]}
                    </button>
                  ))}
                </div>
                <div className="gchips" role="group" aria-label="واژه‌ها برای چیدن / Words to put in order">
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
                      settle(answerMatches(norm(opt), (q.a || []).map(norm)), false);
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
                    {q.q?.fa ? <div className="gqfa"><Fa text={q.q.fa} /></div> : null}
                    <BlankQuestion text={q.q?.en || ''} />
                  </>
                ) : (
                  <>
                    {q.q?.fa ? <div className="gqfa"><Fa text={q.q.fa} /></div> : null}
                    <div className="gq">{q.show || q.q?.en || ''}</div>
                  </>
                )}
                <input
                  className="ginput"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="پاسخ را بنویس… / Type the answer…"
                  aria-label="پاسخ / Answer"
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
                  <button type="button" className="gstart" onClick={checkTyped}>بررسی / Check</button>
                  <button type="button" className="gskip" onClick={() => settle(false, true)}>نمایش پاسخ / Show the answer</button>
                </>
              ) : (
                <button type="button" className="gstart" onClick={next} autoFocus>
                  {i + 1 === total ? 'پایان / Finish' : 'بعدی / Next'}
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
  const titleEn = stage === 'exam' ? 'Exam result' : stage === 'quick' ? 'Quick check result' : 'Practice result';
  const titleFa = stage === 'exam' ? 'نتیجهٔ آزمون' : stage === 'quick' ? 'نتیجهٔ بررسی سریع' : 'نتیجهٔ تمرین';
  let messageFa = '';
  let messageEn = '';
  if (stage === 'quick') {
    const rec = booked?.rec;
    const days = rec ? Math.max(1, Math.round((rec.due - Date.now()) / 864e5)) : 1;
    messageFa = perfect
      ? 'همه را یادت آمد. بررسی بعدی در ' + days + ' روز دیگر.'
      : 'این بار نگه نداشتی — درس فردا برمی‌گردد و تمرینش پایین است.';
    messageEn = perfect
      ? 'All recalled. Next check in ' + days + (days === 1 ? ' day' : ' days') + '.'
      : 'Not held this time — the lesson comes back tomorrow, and the drill is below.';
  } else if (stage === 'practice') {
    messageFa = perfect
      ? 'بی‌غلط — آزمون باز شد.'
      : 'همهٔ پاسخ‌ها باید در یک دور درست باشند. دوباره امتحان کن تا آزمون باز شود.';
    messageEn = perfect
      ? 'Clean run — the exam is unlocked.'
      : 'Every answer has to be right in one run. Try again to open the exam.';
  } else {
    messageFa = percent >= 80
      ? 'آزمون تمام شد — نتیجهٔ قوی.'
      : 'آزمون تمام شد. درس را دوباره بخوان، بعد تمرین را انجام بده.';
    messageEn = percent >= 80
      ? 'Exam complete — a strong result.'
      : 'Exam complete. Read the lesson again, then run the practice.';
  }
  return (
    <>
      <TopBar back={topic.title_fa + ' / ' + topic.title_en} titleEn={titleEn} titleFa={titleFa} meta={score + ' / ' + total} onBack={onLesson} />
      <Section title="Result">
        <div className="gex">
          <div className="gcard gres">
            <div className="gscore">{score + ' / ' + total}</div>
            <div className="gpercent">{percent + '%'}</div>
            <div className="gresultmsg"><Fa text={messageFa} /></div>
            <div className="gresultmsg rden">{messageEn}</div>
            <div className="gacts">
              <button type="button" className="gstart ghost" onClick={onAgain}>دوباره امتحان کن / Try again</button>
              <button type="button" className="gstart ghost" onClick={onLesson}>بازگشت به درس / Back to the lesson</button>
              {stage === 'practice' && perfect && (topic.exam || []).length ? (
                <button type="button" className="gstart" onClick={onExam}>{'🎓 شروع آزمون / Start the exam'}</button>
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
  const levels = [...groups.keys()].sort()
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
              {lv + ' · '}
              <b className="fa" dir="rtl" lang="fa">{band ? band[1] : lv}</b>
              <span className="rden">{band ? band[0] : lv}</span>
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
                      title={t.title_fa + ' — ' + t.title_en}
                      aria-label={t.locked ? `${t.title_fa} — ویژه / Premium` : t.title_fa + ' / ' + t.title_en}
                      onClick={() => { if (t.locked) { askPremium(); return; } onOpen(t); }}
                    >
                      <span className="gb-top">
                        <span className="gb-lv">{lv}</span>
                        {t.locked ? (<span className="lockbadge" aria-hidden="true">{LOCK_SVG}<span>ویژه / Premium</span></span>) : (<span className="gb-open">{'\u203a'}</span>)}
                      </span>
                      <span className="fa gb-fa">{t.title_fa}</span>
                      <span className="gb-t rden">{t.title_en}</span>
                      {t.locked ? <span className="fa">{'\u0642\u0641\u0644 \u0627\u0633\u062a / Locked'}</span> : null}
                    </button>
                    <div className="gacts" data-nosearch="1">
                      <button
                        type="button"
                        className="go"
                        title={n + ' پرسش تمرین — ' + t.title_fa + ' / ' + n + ' practice questions — ' + t.title_en}
                        aria-label={'تمرین ' + t.title_fa + ' / Practice ' + t.title_en}
                        onClick={() => { if (t.locked) { askPremium(); return; } onStart(t, 'practice'); }}
                      >
                        {'تمرین ' + n + ' / Practice ' + n}
                      </button>
                      <button
                        type="button"
                        className={'go exam' + (open ? '' : ' locked')}
                        title={
                          open
                            ? (t.exam_n || 0) + ' پرسش آزمون — ' + t.title_fa + ' / ' + (t.exam_n || 0) + ' exam questions — ' + t.title_en
                            : (t.exam_n || 0) + ' پرسش آزمون (قفل است — اول تمرین را تمام کن) / ' + (t.exam_n || 0) + ' exam questions (locked — finish the practice first)'
                        }
                        aria-label={'آزمون ' + t.title_fa + ' / Exam ' + t.title_en}
                        onClick={() => { if (t.locked) { askPremium(); return; } onStart(t, open ? 'exam' : 'practice'); }}
                      >
                        {'آزمون ' + (t.exam_n || 0) + ' / Exam ' + (t.exam_n || 0)}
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
