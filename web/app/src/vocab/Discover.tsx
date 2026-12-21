/* Discover: the panel's first page and the pages it opens.
 *
 * One list of domains, in one place: the collections narrow that list, the
 * directory shows all of it by band, and a domain opens its words. Nothing
 * here keeps a second copy of the shelf, and nothing fetches
 * /api/vocabulary again.
 */
import { book, useVocab, type From } from './store';
import type { Domain } from './types';
import { Chips, DomainCard, Fa, PageHead, SectionHead } from './parts';
import { WordsPage, WordPage, ExamplesPage } from './Reader';
import { ProgressView } from './Tabs';

const TABS = [
  { id: 'discover', label: '\ud83e\udded Discover' },
  { id: 'progress', label: '\ud83d\udcca \u067e\u06cc\u0634\u0631\u0641\u062a' },
];

const ALL_FA = '\u0647\u0645\u0647\u0654 \u062f\u0633\u062a\u0647\u200c\u0647\u0627';

/** The worldwide search: while a term is typed, every Discover page shows
 *  this one list of the words it matches, in every domain. A hit opens its
 *  word in its own domain, and the way back from there is home. */
function SearchPage({ origin }: { origin: From }) {
  const snap = useVocab();
  const hits = snap.searchHits;
  const total = snap.searchTotal;
  if (!snap.domainsReady) {
    return <p className="vlnote">Opening the word book…</p>;
  }
  if (snap.searching) {
    return <p className="vlnote">Searching every word…</p>;
  }
  return (
    <>
      <PageHead
        en="Search results"
        fa={'جست‌وجو در همهٔ واژه‌ها'}
      />
      {total ? (
        <>
          <div className="vlist">
            {hits.map(({ dom, pair }) => (
              <button
                key={`${dom.id}:${String(pair[0])}`}
                type="button"
                className="vword vhit"
                onClick={() => book.openWord(dom, pair, origin)}
              >
                <div className="vw"><b>{pair[0]}</b></div>
                {pair[1] ? <div className="vfa"><Fa>{pair[1]}</Fa></div> : null}
                <div className="vlmeta vhitdom">
                  {`${dom.title_en} · ${dom.level ?? ''}`}
                </div>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="vlnote">No word in Vocab matches that search.</p>
      )}
    </>
  );
}

/** The first page: the collections, then the whole directory. */
function HomePage() {
  const snap = useVocab();
  const collections = snap.use?.collections ?? [];
  const total = snap.domains.length || 70;
  return (
    <>
      <div className="vlsec">
        <SectionHead
          title="Collections"
          note={`${collections.length} groups \u00b7 every domain is in one`}
        />
        {collections.length ? (
          <div className="vlcolrow">
            {collections.map((col) => (
              <button
                key={col.id}
                type="button"
                className="vlcol"
                onClick={() => book.openCollection(col.id)}
              >
                <b>{col.en}</b>
                <Fa>{col.fa}</Fa>
                <span className="vlcolmeta">
                  {`${col.domains.length} domains \u00b7 ${col.levels.join(' ')}`}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="vlnote">The collections could not be read.</p>
        )}
      </div>
      <button type="button" className="vldomall" onClick={() => book.openAll()}>
        <b>All domains</b>
        <Fa>{ALL_FA}</Fa>
        <span className="vlmeta">{`${total} domains \u00b7 A1 \u2192 C2`}</span>
        <span className="vlmeta">Browse the whole directory without choosing a collection.</span>
      </button>
    </>
  );
}

function AllPage() {
  useVocab();
  const bands = book.bands();
  return (
    <>
      <PageHead
        en="All domains"
        fa={ALL_FA}
        meta="Every domain in the shelf, by level. Pick one to see its words."
      />
      <div className="vlbands">
        {bands.map(({ level, items }) => (
          <div className="vlsec" key={level}>
            <div className="rdlabel">{`${level} \u00b7 ${items.length} domains`}</div>
            <div className="vldgrid">
              {items.map((dom) => (
                <DomainCard
                  key={dom.id}
                  dom={dom}
                  onOpen={() => book.openDomain(dom, { kind: 'all' })}
                />
              ))}
            </div>
          </div>
        ))}
        {bands.length ? null : (
          <p className="vlnote">Opening the directory…</p>
        )}
      </div>
    </>
  );
}

function CollectionPage({ id }: { id: string }) {
  const snap = useVocab();
  const col = (snap.use?.collections ?? []).find((c) => c.id === id) ?? null;
  if (!col) {
    return <div className="vlnone">That collection is not in this copy of the word knowledge.</div>;
  }
  const byId = new Map(snap.domains.map((d) => [d.id, d]));
  const missing = col.domains.filter((domId) => !byId.has(domId));
  const shown = col.domains
    .map((domId) => byId.get(domId))
    .filter((d): d is Domain => d !== undefined);
  return (
    <>
      <PageHead
        en={col.en}
        fa={col.fa}
        meta={`${col.domains.length} domains \u00b7 ${col.levels.join(' ')}`}
      />
      <div className="vldgrid">
        {shown.map((dom) => (
          <DomainCard
            key={dom.id}
            dom={dom}
            onOpen={() => book.openDomain(dom, { kind: 'collection', id: col.id })}
          />
        ))}
        {shown.length ? null : (
          <p className="vlnote">This collection names no domain that exists in the shelf.</p>
        )}
      </div>
      {missing.length ? (
        <p className="vlnote">{`Missing from the shelf: ${missing.join(', ')}`}</p>
      ) : null}
    </>
  );
}

/** The two shortcuts and the page under them. While a search term is
 *  typed, the list under it is the worldwide result on every page but a
 *  single word's own pages. */
export function Discover() {
  const snap = useVocab();
  const route = snap.route;
  const searching = snap.view === 'discover'
    && route.kind !== 'word' && route.kind !== 'examples'
    && !!snap.search.trim();
  return (
    <>
      <Chips active={snap.view} items={TABS} onPick={(id) => book.choose(id as typeof snap.view)} />
      <div className="vlview">
        {snap.view === 'progress' ? <ProgressView />
          : searching ? <SearchPage origin={book.from(route)} />
            : route.kind === 'all' ? <AllPage />
              : route.kind === 'collection' ? <CollectionPage id={route.id} />
                : route.kind === 'words' ? <WordsPage dom={route.dom} from={route.from} />
                  : route.kind === 'word' ? <WordPage dom={route.dom} pair={route.pair} from={route.from} />
                    : route.kind === 'examples' ? <ExamplesPage dom={route.dom} pair={route.pair} from={route.from} />
                      : <HomePage />}
      </div>
    </>
  );
}

