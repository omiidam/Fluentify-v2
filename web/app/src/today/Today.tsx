/* ---- Today's English, as the panel draws it ---------------------------
 * Three cards - a word, an expression, a conversation - for the local date,
 * each folded to one line that is enough to decide whether to open it, and a
 * tick in every header so the day can be marked without opening anything.
 *
 * Everything in this panel is drawn here: the header, the three numbers, the
 * date, the bar, the three cards with their bodies, the footnote and the
 * switch. The page keeps the record and the calendar, and hands them over.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ports } from './ports';
import { ORDER, snapshot, subscribe, toggleDone, type Snapshot } from './store';
import type { Entry, Example, Kind, Line, Turn } from './types';

const KIND_EN: Record<Kind, string> = {
  words: 'Word of the Day',
  expressions: 'Expression of the Day',
  conversations: 'Conversation of the Day',
};

const KIND_FA: Record<Kind, string> = {
  words: 'لغت امروز',
  expressions: 'عبارت امروز',
  conversations: 'مکالمه امروز',
};

function faDate(key: string, fallback: string): string {
  const parts = String(key || '').split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (y === undefined || m === undefined || d === undefined
      || !Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return fallback;
  try {
    const at = new Date(y, m - 1, d);
    return new Intl.DateTimeFormat('fa-IR', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    }).format(at);
  } catch (e) {
    return fallback;
  }
}

const svg = (paths: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
       strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>
);

const ICON: Record<Kind, ReactNode> = {
  words: svg(<><path d="M12 7.6C10.5 6.4 8.5 5.8 6 5.8H4.2v12.4H6c2.5 0 4.5.6 6 1.8" />
    <path d="M12 7.6c1.5-1.2 3.5-1.8 6-1.8h1.8v12.4H18c-2.5 0-4.5.6-6 1.8" /><path d="M12 7.6v12.4" /></>),
  /* solid blocks, not strokes: two outline quotes at 13px read as "55" */
  expressions: svg(<><path fill="currentColor" stroke="none"
    d="M6.4 9.6h4.4v3.9c0 2.4-1.6 4.3-4.4 5.1l-.7-1.6c1.5-.5 2.4-1.4 2.6-2.6H6.4z" />
    <path fill="currentColor" stroke="none"
      d="M14.8 9.6h4.4v3.9c0 2.4-1.6 4.3-4.4 5.1l-.7-1.6c1.5-.5 2.4-1.4 2.6-2.6h-1.9z" /></>),
  conversations: svg(<path d="M20.4 12.4c0 3.5-3.5 6.3-7.8 6.3-1 0-2-.1-2.9-.4l-4.1 1.5 1.2-3.4a5.8 5.8 0 0 1-1.9-4c0-3.5 3.5-6.3 7.7-6.3s7.8 2.8 7.8 6.3z" />),
};

const CHEVRON = (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.9}
       strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.4 4.4 6 8l3.6-3.6" />
  </svg>
);

/** The Persian half of a line, as its own right-to-left run. */
function Fa({ text, className }: { text?: string; className?: string }) {
  if (!text) return null;
  return <div className={className || 'dfa'}>{text}</div>;
}

function Examples({ rows }: { rows?: Example[] }) {
  if (!rows || !rows.length) return null;
  return (
    <>
      <div className="dlabel" dir="rtl" lang="fa">مثال‌ها</div>
      <div className="dex">
        {rows.map((ex, i) => (
          <div className="exrow" key={i}>
            <span className="n">{i + 1}</span>
            <div className="grow">
              <div className="dline">{ex.en}</div>
              <Fa text={ex.fa} className="dline fa" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function WordBody({ entry }: { entry: Entry }) {
  const def: Line = entry.def || {};
  const syn = entry.syn || [];
  const ant = entry.ant || [];
  return (
    <>
      {def.en || def.fa ? (
        <>
          <div className="dlabel" dir="rtl" lang="fa">معنی</div>
          <div className="dline">{def.en}</div>
          <Fa text={def.fa} className="dline fa" />
        </>
      ) : null}
      <Examples rows={entry.examples} />
      {syn.length || ant.length ? (
        <div className="dchips">
          {syn.length ? <span className="dchip"><b dir="rtl" lang="fa">مترادف</b> {syn.join(' · ')}</span> : null}
          {ant.length ? <span className="dchip"><b dir="rtl" lang="fa">متضاد</b> {ant.join(' · ')}</span> : null}
        </div>
      ) : null}
    </>
  );
}

function ExpressionBody({ entry }: { entry: Entry }) {
  const alt: Line = entry.alt || {};
  const blocks: { label: ReactNode; body: Line }[] = [
    { label: <span dir="rtl" lang="fa">یعنی</span>, body: entry.use || {} },
    { label: <span dir="rtl" lang="fa">کجا به کار می‌رود</span>, body: entry.when || {} },
  ];
  return (
    <>
      {blocks.map((block, i) => (block.body.en || block.body.fa ? (
        <div key={i}>
          <div className="dlabel">{block.label}</div>
          <div className="dline">{block.body.en}</div>
          <Fa text={block.body.fa} className="dline fa" />
        </div>
      ) : null))}
      <Examples rows={entry.examples} />
      {alt.en ? (
        <>
          <div className="dlabel" dir="rtl" lang="fa">این هم می‌شود</div>
          <div className="drow">
            <div className="grow">
              <div className="dline">“{alt.en}”</div>
              <Fa text={alt.fa} className="dline fa" />
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}

function ConversationBody({ entry }: { entry: Entry }) {
  const setting: Line = entry.setting || {};
  const turns: Turn[] = entry.turns || [];
  const keys: Line[] = entry.key || [];
  const notes: Line[] = entry.notes || [];
  return (
    <>
      {setting.en ? (
        <>
          <div className="dline">{setting.en}</div>
          <Fa text={setting.fa} className="dline fa" />
        </>
      ) : null}
      <div className="dturns">
        {turns.map((turn, i) => (
          <div className={'dturn' + (i % 2 ? ' alt' : '')} key={i}>
            <div className="dwho">{turn.who}</div>
            <div className="dbubble">
              <div className="dline">{turn.en}</div>
              <Fa text={turn.fa} />
            </div>
          </div>
        ))}
      </div>
      {keys.length ? (
        <div className="dchips">
          {keys.map((key, i) => (
            <span className="dchip" key={i}>
              {key.en} — <bdi className="fa" lang="fa" dir="rtl">{key.fa}</bdi>
            </span>
          ))}
        </div>
      ) : null}
      {notes.map((note, i) => (
        <div key={i}>
          {note.en ? <div className="dnote">{note.en}</div> : null}
          <Fa text={note.fa} className="dnote dfa" />
        </div>
      ))}
    </>
  );
}

/** The one line of the item that says whether it is worth opening. */
function Lead({ kind, entry }: { kind: Kind; entry: Entry }) {
  if (kind === 'words') {
    return (
      <div className="dlead">
        <div className="dword">
          {entry.en}
          {entry.ipa ? <span className="dipa">{entry.ipa}</span> : null}
        </div>
        {entry.pos ? <div className="dpos">{entry.pos}</div> : null}
        <Fa text={entry.fa} />
      </div>
    );
  }
  if (kind === 'expressions') {
    return <div className="dlead"><div className="dquote">“{entry.en}”</div><Fa text={entry.fa} /></div>;
  }
  const topic: Line = entry.topic || {};
  return <div className="dlead"><div className="dquote">{topic.en}</div><Fa text={topic.fa} /></div>;
}

/* One-tap save. The button itself is the shared Review bridge, mounted into
   this span so React never owns its pressed state. */
function Bookmark({ entry }: { entry: Entry }) {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    el.replaceChildren();
    const b = ports().bookmark?.({ en: entry.en || '', fa: entry.fa || '', level: entry.level || '' });
    if (b) { b.classList.add('rv-inline'); el.appendChild(b); }
  }, [entry.en, entry.fa, entry.level]);
  return <span className="dbook" ref={host} />;
}

function Card({ kind, entry, done }: { kind: Kind; entry: Entry | null; done: boolean }) {
  const [open, setOpen] = useState(false);
  const [persian, setPersian] = useState(true);
  if (!entry) {
    return (
      <div className="dcard" data-kind={kind}>
        <div className="dtop">
          <span className="dico">{ICON[kind]}</span>
          <span className="dkind" dir="rtl" lang="fa">{KIND_FA[kind]}<small dir="ltr" lang="en">{KIND_EN[kind]}</small></span>
        </div>
        <div className="dnone" dir="rtl" lang="fa">این مورد در کاتالوگ نیست.</div>
      </div>
    );
  }
  const body = kind === 'words' ? <WordBody entry={entry} />
    : kind === 'expressions' ? <ExpressionBody entry={entry} />
      : <ConversationBody entry={entry} />;
  return (
    <div className={'dcard' + (done ? ' done' : '') + (open ? ' open' : '') + (persian ? '' : ' persian-off')}
         data-kind={kind}>
      <div className="dtop">
        <span className="dico">{ICON[kind]}</span>
        <span className="dkind" dir="rtl" lang="fa">{KIND_FA[kind]}<small dir="ltr" lang="en">{KIND_EN[kind]}</small></span>
        <span className="spacer" />
        {kind === 'expressions' && entry.register ? <span className="dreg">{entry.register}</span> : null}
        {entry.level ? <span className="dlvl">{entry.level}</span> : null}
        {kind !== 'conversations' ? <Bookmark entry={entry} /> : null}
        <button type="button" className={'dtick' + (done ? ' on' : '')} data-done={entry.id}
                aria-pressed={done ? 'true' : 'false'} title="انجام شد"
                aria-label="علامت انجام‌شده" onClick={() => { toggleDone(entry.id); }}>✓</button>
        <button type="button" className="dmore" data-more="1" aria-expanded={open ? 'true' : 'false'}
                title="بیشتر" aria-label="نمایش بیشتر"
                onClick={() => { setOpen(!open); }}>{CHEVRON}</button>
      </div>
      <Lead kind={kind} entry={entry} />
      <div className="dbody">
        {body}
        {kind === 'conversations' ? (
          <div className="dtools">
            <button type="button" className="dbtn" data-persian="1" dir="rtl" lang="fa"
                    aria-pressed={persian ? 'true' : 'false'}
                    onClick={() => { setPersian(!persian); }}>
              {persian ? 'ترجمهٔ فارسی: روشن' : 'ترجمهٔ فارسی: خاموش'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Facts({ snap }: { snap: Snapshot }) {
  const rows: [string, string][] = [
    [snap.done + ' / 3', 'انجام‌شده امروز'],
    [String(snap.streak), 'روز پشت سر هم'],
    [String(snap.left), 'باقی‌مانده امروز'],
  ];
  return (
    <div className="dfacts">
      {rows.map(([n, fa]) => (
        <div key={fa}>
          <b>{n}</b>
          <span dir="rtl" lang="fa">{fa}</span>
        </div>
      ))}
    </div>
  );
}

export function Today() {
  const snap = useSyncExternalStore(subscribe, snapshot);
  const pct = Math.round((snap.done / 3) * 100);
  return (
    <>
      <div className="dhead">
        <Facts snap={snap} />
      </div>
      <div className="dbar">
        <span className="ddate" id="ddate">{faDate(snap.key, snap.label)}</span>
        <div className="dtrack" role="progressbar" aria-label="پیشرفت امروز"
             aria-valuemin={0} aria-valuemax={3} aria-valuenow={snap.done} id="dtrack">
          <i id="dfill" style={{ width: pct + '%' }} />
        </div>
      </div>
      <div className="dcards" id="dcards">
        {!snap.ready ? (
          <div className="dcard">
            <div className="dnone" dir="rtl" lang="fa">
              {snap.failed
                ? 'درس امروز بارگذاری نشد — اتصال را بررسی کن و یک بار دیگر این بخش را باز کن.'
                : 'در حال خواندن درس امروز…'}
            </div>
          </div>
        ) : (
          ORDER.map((kind) => {
            const row = snap.rows.find((r) => r.kind === kind);
            return <Card key={kind} kind={kind} entry={row ? row.entry : null} done={!!row && row.done} />;
          })
        )}
      </div>
    </>
  );
}
