/* The pieces every vocabulary page is built from: the Persian line, the page
 * heading, the section label, the chip row, the three-choice question and the
 * two card shapes. Each one keeps the class names the stylesheet already
 * styles, so the panel looks the same while React owns the markup.
 */
import type { ReactNode } from 'react';
import type { Domain } from './types';

export function Fa({ children }: { children: ReactNode }) {
  return <span className="fa" dir="rtl" lang="fa">{children}</span>;
}

export interface ChipItem {
  id: string;
  label: string;
}

export function Chips({ active, items, onPick }: {
  active: string;
  items: ChipItem[];
  onPick(id: string): void;
}) {
  return (
    <div className="vltabs" role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={'vltab' + (item.id === active ? ' on' : '')}
          aria-pressed={item.id === active}
          role="tab"
          onClick={() => onPick(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function SectionHead({ n, title, fa, note }: {
  n?: string;
  title: string;
  fa?: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="vlsechead">
      {n ? <span className="vlnum">{n}</span> : null}
      <b>{title}</b>
      {fa ? <Fa>{fa}</Fa> : null}
      {note ? <span className="vlmeta">{note}</span> : null}
    </div>
  );
}

/** A page's heading: both languages, and one line of context. */
export function PageHead({ en, fa, meta }: { en: string; fa?: ReactNode; meta?: ReactNode }) {
  return (
    <div className="vlphead">
      <b className="vlptitle">{en}</b>
      {fa ? <Fa>{fa}</Fa> : null}
      {meta ? <span className="vlmeta vpagemeta">{meta}</span> : null}
    </div>
  );
}

/** The bar a word, its list or its examples opens under: one way back. */
export function Bar({ back, en, fa, meta, onBack }: {
  back: string;
  en: string;
  fa?: ReactNode;
  meta?: string;
  onBack(): void;
}) {
  return (
    <div className="stbar vbar">
      <button type="button" className="rdback vback" onClick={onBack}>{'\u2039 ' + back}</button>
      <div className="vhead">
        <b>{en}</b>
        {fa ? <Fa>{fa}</Fa> : null}
      </div>
      {meta ? <span className="vlevel">{meta}</span> : null}
    </div>
  );
}

/** A domain as a card, the same fields the shelf showed. A locked card keeps
 *  its place, its level and its count, and carries a lock instead of opening.
 *  The caption says which account opens it; the server sent no words. */
export function DomainCard({ dom, onOpen }: {
  dom: Domain;
  onOpen(): void;
}) {
  const words = dom.count ?? (dom.words ?? []).length;
  const locked = dom.locked === true;
  return (
    <button
      type="button"
      className={'vldom' + (locked ? ' is-locked' : '')}
      data-dom={dom.id}
      {...(locked ? { 'data-locked': 'true' } : {})}
      aria-label={locked ? `${dom.title_en} — Premium` : dom.title_en}
      onClick={onOpen}
    >
      <span className="vldomtop">
        <span className="vldomlv">{dom.level ?? ''}</span>
        {locked ? (
          <span className="lockbadge" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4" /><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" /></svg>
            <span>Premium</span>
          </span>
        ) : null}
      </span>
      <b className="vldomt">{dom.title_en}</b>
      {dom.title_fa ? <Fa>{dom.title_fa}</Fa> : null}
      <span className="vlmeta">
        {words + ' words'}
      </span>
      {locked ? <Fa>{'\u0642\u0641\u0644 \u0627\u0633\u062a'}</Fa> : null}
    </button>
  );
}
