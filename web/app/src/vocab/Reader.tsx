/* The reader pages: a domain's words, one word, and its examples.
 *
 * The word's own page is where a word is met - opening it puts the word in the
 * review line and on the first rung of the mastery ladder - and it is the only
 * page that reads the dictionary and the knowledge file, each once.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { book, useVocab, type From } from './store';
import { ports, readExamplesFor, speak } from './ports';
import type { Domain, Example, Pair, UseEntry } from './types';
import { Bar, Fa } from './parts';

/** The bookmark the review deck builds, placed on a React card. */
function Mark({ en, fa, level }: { en: string; fa: string; level: string }) {
  const slot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ports().bookmark?.({ en, fa, level }) ?? null;
    const host = slot.current;
    if (!node || !host) return;
    host.appendChild(node);
    return () => {
      host.innerHTML = '';
    };
  }, [en, fa, level]);
  return <span className="vmark" ref={slot} />;
}

function formBits(entry: UseEntry): string {
  const seq = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
  return [
    entry.pos ?? '',
    entry.ipa ? `/${entry.ipa}/` : '',
    entry.syl ? `${entry.syl}${entry.syl === 1 ? ' syllable' : ' syllables'}` : '',
    entry.stress ? `stress ${seq(entry.stress)}` : '',
  ].filter(Boolean).join(' \u00b7 ');
}

/** Everything a word page knows about the word beyond its dictionary senses. */
function Alongside({ entry }: { entry: UseEntry }) {
  const snap = useVocab();
  const bits = formBits(entry);
  const passages = (entry.wild ?? [])
    .map((id) => (snap.use?.wild ?? []).find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => p !== undefined);
  return (
    <>
      {bits || entry.infl || entry.fam ? (
        <div className="rdsec vnode">
          <div className="rdlabel">Form<Fa>{'\u0634\u06a9\u0644'}</Fa></div>
          <div className="vlcard">
            {bits ? <div className="vlmeta">{bits}</div> : null}
            {entry.infl ? (
              <div className="vlwords">
                {entry.infl.map((form) => <span className="vlword" key={form.f}><b>{form.f}</b></span>)}
              </div>
            ) : null}
            {entry.fam ? (
              <>
                <div className="vlmeta">Word family</div>
                <div className="vlwords">
                  {entry.fam.map((word) => (
                    <span className="vlword" key={word.w}>
                      <b>{word.w}</b>
                      <Fa>{word.pos + (word.fa ? ` \u00b7 ${word.fa}` : '')}</Fa>
                    </span>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      {entry.glosses || entry.reg ? (
        <div className="rdsec vnode">
          <div className="rdlabel">Meaning<Fa>{'\u0645\u0639\u0646\u06cc'}</Fa></div>
          <div className="vlcard">
            {(entry.glosses ?? []).map((gloss) => (
              <div className="vdef" key={gloss.domain + gloss.fa}>
                <span className="vpos">{gloss.domain}</span>
                <Fa>{gloss.fa}</Fa>
              </div>
            ))}
            {entry.reg ? (
              <div className="vlmeta">
                {`Register: ${entry.reg}${entry.reg_note ? ` \u2014 ${entry.reg_note}` : ''}`}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {entry.colls || entry.pats || entry.bad || entry.bridge || entry.use || passages.length ? (
        <div className="rdsec vnode">
          <div className="rdlabel">Use<Fa>{'\u06a9\u0627\u0631\u0628\u0631\u062f'}</Fa></div>
          <div className="vlcard">
            {entry.colls ? (
              <>
                <div className="vlmeta">Collocations</div>
                <div className="vlwords">
                  {entry.colls.map((coll) => (
                    <span className="vlword" key={coll.en}>
                      <b>{coll.en}</b>
                      {coll.fa ? <Fa>{coll.fa}</Fa> : null}
                    </span>
                  ))}
                </div>
              </>
            ) : null}
            {(entry.pats ?? []).map((pat) => (
              <div className="vdef" key={pat.p}>
                <span className="vtext">{pat.p}</span>
                <div className="vlexample">{pat.ex}</div>
                {pat.fa ? <Fa>{pat.fa}</Fa> : null}
              </div>
            ))}
            {(entry.bad ?? []).map((miss) => (
              <div className="vdef" key={miss.bad}>
                <span className="vlno">{`\u2717 ${miss.bad}`}</span>
                <div className="vlok">{`\u2713 ${miss.good}`}</div>
                <div className="vlmeta">{miss.why}</div>
              </div>
            ))}
            {entry.bridge ? (
              <>
                <div className="vlmeta">Persian Bridge</div>
                <span className="vlno">{`\u2717 ${entry.bridge.bad}`}</span>
                <span className="vlok">{`\u2713 ${entry.bridge.good}`}</span>
                <div className="vlmeta">{entry.bridge.why}</div>
              </>
            ) : null}
            {(entry.use ?? []).map((task) => (
              <div key={task.task}>
                <div className="vlmeta">{`Use it today \u00b7 ${task.task}`}</div>
                <div className="vlexample">{task.frame}</div>
                <div className="vlmeta">{`Model: ${task.example}`}</div>
              </div>
            ))}
            {passages.map((passage) => (
              <div key={passage.id}>
                <div className="vlmeta">{`In the wild \u00b7 ${passage.kind}`}</div>
                <p className="vltext">{passage.text}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

export function WordsPage({ dom, from }: { dom: Domain; from: From }) {
  const snap = useVocab();
  const live = snap.domains.find((d) => d.id === dom.id) ?? dom;
  const words = live.words ?? [];
  return (
    <>
      <Bar
        back={from.kind === 'home' ? 'Dialogue' : 'Vocabulary'}
        en={dom.title_en}
        fa={dom.title_fa}
        meta={`${dom.count ?? (dom.words ?? []).length} words \u00b7 ${dom.level ?? ''}`}
        onBack={() => book.setRoute(from)}
      />
      {words.length ? (
        Array.from({ length: Math.ceil(words.length / 20) }, (_unused, leaf) => {
          const slice = words.slice(leaf * 20, leaf * 20 + 20);
          const first = leaf * 20 + 1;
          return (
            <div className="rdsec vnode" key={leaf}>
              <div className="rdlabel">
                {`Words ${first}\u2013${first + slice.length - 1}`}
              </div>
              <div className="vlist">
                {slice.map((pair) => (
                  <div className="vcell" key={pair[0]}>
                    <button
                      type="button"
                      className="vword"
                      onClick={() => book.openWord(dom, pair, from)}
                    >
                      <div className="vw"><b>{pair[0]}</b></div>
                      {pair[1] ? <div className="vfa"><Fa>{pair[1]}</Fa></div> : null}
                    </button>
                    <Mark en={pair[0]} fa={pair[1] ?? ''} level={dom.level ?? ''} />
                  </div>
                ))}
              </div>
            </div>
          );
        })
      ) : snap.wordsLoading === dom.id ? (
        <div className="rdsec vnode">
          <div className="rdlabel">Words<Fa>{'\u0648\u0627\u0698\u0647\u200c\u0647\u0627'}</Fa></div>
          <div className="vnote">Opening the words…</div>
        </div>
      ) : (
        <div className="rdsec vnode">
          <div className="rdlabel">Words<Fa>{'\u0648\u0627\u0698\u0647\u200c\u0647\u0627'}</Fa></div>
          <div className="vnote">No word is listed in this domain yet.</div>
        </div>
      )}
    </>
  );
}

export function WordPage({ dom, pair, from }: { dom: Domain; pair: Pair; from: From }) {
  const [ipa, setIpa] = useState('');
  const [senses, setSenses] = useState<[string, string, string?][] | null>(null);
  const [examples, setExamples] = useState<Example[]>([]);
  const entry = book.entry(pair[0]);

  useEffect(() => {
    let live = true;
    ports().senses(pair[0]).then((record) => {
      if (!live) return;
      if (record?.ipa) setIpa(record.ipa);
      setSenses((record?.senses ?? []).slice(0, 6));
    }).catch(() => {
      if (live) setSenses([]);
    });
    readExamplesFor(pair[0]).then((doc) => {
      if (!live) return;
      const record = doc.words[String(pair[0]).toLowerCase()];
      setExamples((record?.examples ?? []).filter((e) => e && e.en));
    }).catch(() => { /* the door still opens; the count is just missing */ });
    return () => { live = false; };
  }, [pair]);

  return (
    <>
      <Bar
        back={dom.title_en}
        en={pair[0]}
        fa={pair[1]}
        meta="Word"
        onBack={() => book.setRoute({ kind: 'words', dom, from })}
      />
      <div className="rdsec vnode">
        <div className="rdlabel">Meaning<Fa>{'\u0645\u0639\u0646\u06cc'}</Fa></div>
        <div className="vfull">
          <div className="vw">
            <b>{pair[0]}</b>
            <button
              type="button"
              className="vplay"
              title={'Hear it \u2014 \u062a\u0644\u0641\u0638'}
              aria-label={`Hear ${pair[0]}`}
              onClick={() => speak(pair[0])}
            >
              {'\ud83d\udd0a'}
            </button>
            <Mark en={pair[0]} fa={pair[1] ?? ''} level={dom.level ?? ''} />
          </div>
          {pair[1] ? <div className="vfa"><Fa>{pair[1]}</Fa></div> : null}
          <div className="vipa">{ipa ? `/${ipa}/` : ''}</div>
          <div className="vdefs">
            {senses === null ? null
              : senses.length ? senses.map((sense, at) => (
                <div className="vdef" key={`${at}-${sense[1]}`}>
                  <span className="vpos">{sense[0] ?? ''}</span>
                  <span className="vtext">{sense[1] ?? ''}</span>
                  {sense[2] ? <div className="vdef-fa"><Fa>{sense[2]}</Fa></div> : null}
                </div>
              )) : (
                <div className="vnote">No definition is recorded for this word yet.</div>
              )}
          </div>
        </div>
      </div>

      <div className="rdsec vnode">
        <div className="rdlabel">Examples<Fa>{'\u0646\u0645\u0648\u0646\u0647\u200c\u0647\u0627'}</Fa></div>
        <button type="button" className="vex-open" onClick={() => book.openExamples(dom, pair, from)}>
          <b>Examples</b>
          <Fa>{'\u0646\u0645\u0648\u0646\u0647\u200c\u0647\u0627'}</Fa>
          <span className="vex-meta">
            {examples.length
              ? `${examples.length} sentence${examples.length === 1 ? '' : 's'} \u00b7 `
                + [...new Set(examples.map((e) => e.level))].join(' \u00b7 ')
              : ''}
          </span>
          <span className="vex-go">{'\u203a'}</span>
        </button>
      </div>

      {entry ? <Alongside entry={entry} /> : null}
    </>
  );
}

/** The sentence with the word marked inside it. */
function Marked({ text, marks }: { text: string; marks?: string[] }) {
  const parts = useMemo((): ReactNode[] => {
    const list = (marks ?? []).filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (!list.length) return [text];
    const escaped = list.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(`(${escaped.join('|')})`, 'gi');
    const out: ReactNode[] = [];
    let last = 0;
    let hit = re.exec(text);
    let at = 0;
    while (hit !== null) {
      if (hit.index > last) out.push(text.slice(last, hit.index));
      out.push(<mark className="vex-mark" key={`${at}-${hit[0]}`}>{hit[0]}</mark>);
      at += 1;
      last = hit.index + hit[0].length;
      hit = re.exec(text);
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }, [text, marks]);
  return <>{parts}</>;
}

export function ExamplesPage({ dom, pair, from }: { dom: Domain; pair: Pair; from: From }) {
  const [record, setRecord] = useState<{ ipa?: string; fa?: string; level?: string; marks?: string[] } | null>(null);
  const [examples, setExamples] = useState<Example[] | null>(null);
  const [band, setBand] = useState('all');

  useEffect(() => {
    let live = true;
    readExamplesFor(pair[0]).then((doc) => {
      if (!live) return;
      const found = doc.words[String(pair[0]).toLowerCase()] ?? null;
      setRecord(found);
      setExamples((found?.examples ?? []).filter((e) => e && e.en));
    }).catch(() => {
      if (live) setExamples([]);
    });
    return () => { live = false; };
  }, [pair]);

  const all = examples ?? [];
  const bands = [...new Set(all.map((e) => e.level))];
  const shown = band === 'all' ? all : all.filter((e) => e.level === band);

  return (
    <>
      <Bar
        back={pair[0]}
        en="Examples"
        fa={'\u0646\u0645\u0648\u0646\u0647\u200c\u0647\u0627'}
        meta={record?.level ?? ''}
        onBack={() => book.setRoute({ kind: 'word', dom, pair, from })}
      />
      {examples === null ? (
        <div className="rdsec vnode">
          <div className="vnote">Reading the examples{'\u2026'}</div>
        </div>
      ) : !all.length ? (
        <div className="rdsec vnode">
          <div className="vnote">No examples for this word yet.</div>
        </div>
      ) : (
        <>
          <div className="rdsec vnode vex-hero">
            <div className="vh-top">
              <b className="vh-word">{pair[0]}</b>
              {record?.ipa ? <span className="vh-ipa">{`/${record.ipa}/`}</span> : null}
              <button
                type="button"
                className="vplay"
                title="Hear the word"
                aria-label={`Hear ${pair[0]}`}
                onClick={() => speak(pair[0])}
              >
                {'\ud83d\udd0a'}
              </button>
            </div>
            {record?.fa ? <span className="vh-fa fa" dir="rtl" lang="fa">{record.fa}</span> : null}
            <div className="vh-stats">
              {record?.level ? <span className="vex-band">{record.level}</span> : null}
              <span className="vh-count">
                {`${all.length}${all.length === 1 ? ' example' : ' examples'} \u00b7 `
                  + `${bands.length}${bands.length === 1 ? ' band' : ' bands'} \u00b7 Persian`}
              </span>
            </div>
          </div>

          {bands.length > 1 ? (
            <div className="vex-filters vnode">
              <button
                type="button"
                className={'vex-chip' + (band === 'all' ? ' on' : '')}
                onClick={() => setBand('all')}
              >
                {`All \u00b7 ${all.length}`}
              </button>
              {bands.map((level) => (
                <button
                  key={level}
                  type="button"
                  className={'vex-chip' + (band === level ? ' on' : '')}
                  onClick={() => setBand(level)}
                >
                  {level}
                </button>
              ))}
            </div>
          ) : null}

          {shown.length ? (
            <div className="rdsec vnode vex-list">
              {shown.map((example, at) => (
                <div className="vex-card" key={`${at}-${example.en}`}>
                  <div className="vex-card-top">
                    <span className="vex-num">{String(at + 1)}</span>
                    <span className="vex-band">{example.level}</span>
                    <button
                      type="button"
                      className="vex-say"
                      title="Hear this sentence"
                      aria-label="Hear this sentence"
                      onClick={() => speak(example.en)}
                    >
                      {'\ud83d\udd0a'}
                    </button>
                  </div>
                  <p className="vex-say-en">
                    <Marked text={example.en} marks={record?.marks} />
                  </p>
                  <span className="vex-fa fa" dir="rtl" lang="fa">{example.fa ?? ''}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="rdsec vnode">
              <div className="vnote">No examples in this band.</div>
            </div>
          )}
        </>
      )}
    </>
  );
}
