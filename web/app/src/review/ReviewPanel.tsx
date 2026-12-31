/* The review panel, as React components.
 *
 * The markup is the page's own: every element carries the class the stylesheet
 * already styles (.rtop, .rtab, .rcard, .rword, .racts, .rdots, .rrow,
 * .rlist), so the panel looks the same as before and the theme's variables
 * still colour it. What changed is who builds it - React, with keys and no
 * innerHTML - and that the four answers to a card are icons now.
 *
 * Again, Hard, Good and Easy used to be four words on four buttons, which
 * made the busiest row in the panel read as a paragraph. They are the same
 * four answers in the same order, drawn as four glyphs with their meaning in
 * the tooltip and the accessible name, in the colours the schedule already
 * uses elsewhere: coral to see it again, amber for hard, emerald for good,
 * blue for easy.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { MAX_DOTS, ReviewDeck } from './deck';
import { recordExerciseResults } from '../intelligence/exerciseResults';
import { reviewIcon } from './icons';
import type { ReviewGlyph } from './icons';
import type { ReviewItem, ReviewMode, Verdict } from './types';

const POS_FA: Record<string, string> = {
  noun: 'اسم', verb: 'فعل', adj: 'صفت', adv: 'قید', prep: 'حرف اضافه',
  adjective: 'صفت', adverb: 'قید', preposition: 'حرف اضافه',
  conjunction: 'حرف ربط', pronoun: 'ضمیر', determiner: 'حرف تعریف',
  number: 'عدد', interjection: 'حرف ندا', phrase: 'عبارت',
};

interface Answer {
  key: string;
  glyph: ReviewGlyph;
  verdict: Verdict;
  /** The English the card is graded as, and its Persian in the tooltip. */
  label: string;
  fa: string;
  cls: string;
}

/* The panel's one list of answers, in schedule order. The tooltip is the
   meaning: the card shows a glyph because four rows of words crowded it, not
   because the words were noise. */
const ANSWERS: Answer[] = [
  { key: 'again', glyph: 'again', verdict: 0, label: 'Again', fa: 'دوباره', cls: 'again' },
  { key: 'hard', glyph: 'hard', verdict: 1, label: 'Hard', fa: 'سخت', cls: 'hard' },
  { key: 'good', glyph: 'good', verdict: 2, label: 'Good', fa: 'خوب', cls: 'good' },
  { key: 'easy', glyph: 'easy', verdict: 3, label: 'Easy', fa: 'آسان', cls: 'easy' },
];

interface VerdictButtonsProps {
  onPick: (verdict: Verdict) => void;
  /** The verdict this card last took, so its glyph can stay marked. */
  chosen?: Verdict | null;
}

function VerdictButtons({ onPick, chosen = null }: VerdictButtonsProps) {
  return (
    <div className="racts rvacts">
      {ANSWERS.map((a) => (
        <button
          key={a.key}
          type="button"
          className={`rvact ${a.cls}${chosen === a.verdict ? ' on' : ''}`}
          title={`${a.label} — ${a.fa}`}
          aria-label={`${a.label} — ${a.fa}`}
          aria-pressed={chosen === a.verdict}
          data-verdict={a.verdict}
          onClick={() => onPick(a.verdict)}
          dangerouslySetInnerHTML={{ __html: reviewIcon(a.glyph, 'rvact-i') }}
        />
      ))}
    </div>
  );
}

interface Props {
  deck: ReviewDeck;
  speak: (text: string) => void;
}

export function ReviewPanel({ deck, speak }: Props) {
  const items = useSyncExternalStore(deck.subscribe, deck.snapshot, deck.snapshot);
  const [mode, setMode] = useState<ReviewMode>('cards');
  const [at, setAt] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [tick, setTick] = useState(0);

  /* Opening the panel is the one moment the Due line can have changed under
     it (midnight passed, another section graded a word), so the page asks for
     a repaint instead of the module guessing. */
  useEffect(() => {
    const onRefresh = () => setTick((n) => n + 1);
    window.addEventListener('fluentify:review-refresh', onRefresh);
    return () => window.removeEventListener('fluentify:review-refresh', onRefresh);
  }, []);

  const today = useMemo(() => new Date(), [tick, items]);
  const dueCount = useMemo(() => deck.due(todayKey(today)).length, [deck, today]);
  const due = useMemo(
    () => (mode === 'due' ? deck.due(todayKey(today)) : []),
    [deck, mode, today],
  );

  if (!items.length) {
    return (
      <div className="rempty">
        <span className="big" aria-hidden="true">⭐</span>
        No words saved yet.<br />
        Open any word card and tap the bookmark — or type{' '}
        <b>&quot;save apple to review&quot;</b>.<br />
        <bdi className="fa" lang="fa" dir="rtl">
          هنوز واژه‌ای ذخیره نشده. روی هر کارت واژه، نشانک را بزنید.
        </bdi>
      </div>
    );
  }

  const pct = deck.percent();
  const current = deck.at(at);
  const dots = items.slice(0, MAX_DOTS);

  const select = (next: ReviewMode) => {
    setMode(next);
    setAt(0);
    setFlipped(false);
  };

  const grade = (item: ReviewItem, verdict: Verdict) => {
    recordExerciseResults({
      exercise_id: 'review:cards',
      question_id: 'review:' + item.id,
      topic: 'saved vocabulary',
      skill: 'vocabulary_recognition',
      submitted_answer: ANSWERS[verdict]?.label ?? String(verdict),
      correct: verdict >= 2,
      difficulty: item.level || '',
      evaluation: { verdict },
    });
    deck.grade(item, verdict);
    setAt((n) => (n + 1 >= deck.count ? 0 : n + 1));
    setFlipped(false);
  };

  return (
    <>
      <div className="rtop">
        <button
          type="button"
          className={`rtab${mode === 'cards' ? ' on' : ''}`}
          aria-pressed={mode === 'cards'}
          onClick={() => select('cards')}
        >🃏 Cards</button>
        <button
          type="button"
          className={`rtab${mode === 'due' ? ' on' : ''}`}
          aria-pressed={mode === 'due'}
          onClick={() => select('due')}
        >⏰ Due{dueCount ? ` · ${dueCount}` : ''}</button>
        <button
          type="button"
          className={`rtab${mode === 'list' ? ' on' : ''}`}
          aria-pressed={mode === 'list'}
          onClick={() => select('list')}
        >📋 List</button>
        <div className="rprog" role="presentation">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="rcount">{deck.mastered}/{items.length} mastered · {pct}%</div>
        <button type="button" className="rtab rdanger" onClick={() => deck.restart()}>↻ Restart</button>
        <button type="button" className="rtab rdanger" onClick={() => deck.clear()}>🗑 Empty</button>
      </div>

      {mode === 'cards' && current ? (
        <>
          <div className="rcard">
            <div className="rword">{current.en}</div>
            {current.pos ? (
              <span className="rpos">{POS_FA[current.pos] ?? current.pos}</span>
            ) : null}
            <div className={`rfa${flipped ? '' : ' rhidden'}`}>{current.fa || '—'}</div>
            {current.forms.length ? (
              <div className={`rforms${flipped ? '' : ' rhidden'}`}>
                {current.forms.join(' · ')}
              </div>
            ) : null}
            <div className="rlvl">CEFR {current.level || 'A1'}</div>
          </div>

          <div className="racts">
            <button
              type="button"
              className="rbtn play"
              title="Listen — گوش بده"
              aria-label="Listen — گوش بده"
              onClick={() => speak(current.en)}
            >🔊</button>
            <button
              type="button"
              className="rbtn"
              style={{ background: 'var(--line)' }}
              onClick={() => setFlipped((f) => !f)}
            >{flipped ? '🙈 Hide' : '👁 Show meaning'}</button>
          </div>

          {flipped ? (
            <VerdictButtons
              chosen={current.last}
              onPick={(verdict) => grade(current, verdict)}
            />
          ) : null}

          <div className="rdots" aria-hidden="true">
            {dots.map((item, i) => (
              <span
                key={item.id}
                className={`rdot${item.ok ? ' on' : ''}${i === at ? ' now' : ''}`}
              />
            ))}
          </div>
        </>
      ) : null}

      {mode === 'due' ? (
        due.length ? (
          <div className="rlist">
            {due.map(({ led, item }) => (
              <div className="rrow" key={led.k}>
                <div className="rmain">
                  <div className="ren">{led.en || item?.en || ''}</div>
                  <div className="rfa2">
                    {led.fa || item?.fa || '—'}
                    {item?.forms.length ? `   ·   ${item.forms.join(' · ')}` : ''}
                  </div>
                </div>
                <VerdictButtons
                  chosen={item?.last ?? null}
                  onPick={(verdict) => {
                    recordExerciseResults({
                      exercise_id: 'review:due',
                      question_id: 'review:' + (item?.id ?? led.en),
                      topic: 'saved vocabulary',
                      skill: 'vocabulary_recognition',
                      submitted_answer: ANSWERS[verdict]?.label ?? String(verdict),
                      correct: verdict >= 2,
                      difficulty: item?.level || led.level || '',
                      evaluation: { verdict },
                    });
                    deck.gradeWord(item?.id ?? led.en, verdict);
                  }}
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="rempty">
            Nothing is due today.<br />
            <bdi className="fa" lang="fa" dir="rtl">امروز چیزی برای مرور نیست.</bdi>
          </div>
        )
      ) : null}

      {mode === 'list' ? (
        <div className="rlist">
          {items.map((item) => (
            <div className={`rrow${item.ok ? ' ok' : ''}`} key={item.id}>
              <div className="rmain">
                <div className="ren">{item.en}</div>
                <div className="rfa2">
                  {item.fa || '—'}{item.forms.length ? `   ·   ${item.forms.join(' · ')}` : ''}
                </div>
              </div>
              <button
                type="button"
                className="ricon"
                title="Listen — گوش بده"
                aria-label={`Listen — ${item.en}`}
                onClick={() => speak(item.en)}
              >🔊</button>
              <button
                type="button"
                className="ricon del"
                title="Remove — حذف"
                aria-label={`Remove ${item.en} from review — حذف`}
                onClick={() => deck.remove(item.id)}
              >✕</button>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

/** The ledger's day key, without reaching into it for a date formatter. */
function todayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
