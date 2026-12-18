/* ---- the grammar shelf's search lines -------------------------------------
 * The field itself is static page markup (#gsearch in #gpanel), adopted into
 * the header row by Panels.ensureShell - exactly where Vocabulary's #vsearch
 * lives, and for the same reason: the header row hides itself when it finds
 * no .psearch in the panel, so a shelf with no field loses the magnifier row
 * as well as the filter. And the text has to survive a route change no route
 * owns, so it lives outside the React root and outside the store too.
 *
 * What this file draws is what PanelSearch used to say under that field: the
 * count (twelve of forty-eight · the words typed) and, when nothing matches,
 * the line that says so in both languages. The shelf filters its rows from
 * the store's own search string; these two lines are the only DOM the page
 * still builds for Grammar, and they read that same string, so they cannot
 * disagree with the rows they describe.
 */
import type { GrammarBook } from './store';

/** The count under the header search, as PanelSearch wrote it. */
export function SearchCount({ book, shownCount, totalCount }: {
  book: GrammarBook;
  shownCount: number;
  totalCount: number;
}) {
  const q = book.search();
  return (
    <div className="pcount" id="gpanelcount">
      {q
        ? <>{shownCount + ' از ' + totalCount + ' · '}<bdi className="fa" lang="fa" dir="rtl">{q}</bdi>
            <span className="rden"> · {shownCount + ' of ' + totalCount}</span></>
        : <><bdi className="fa" lang="fa" dir="rtl">نمایش همه</bdi><span className="rden"> / Show all</span>{' · ' + totalCount}</>}
    </div>
  );
}

/** The nothing-matches line, in the same words PanelSearch used. */
export function SearchEmpty({ book }: { book: GrammarBook }) {
  const q = book.search();
  if (!q) return null;
  return (
    <div className="pempty" data-search="1">
      {'چیزی پیدا نشد — املای دیگری را امتحان کن: '}
      <b>{q.length > 28 ? q.slice(0, 28) + '…' : q}</b>
      {'.'}
      <br />
      <span className="rden">
        {'Nothing matches '}
        <b>{q.length > 28 ? q.slice(0, 28) + '…' : q}</b>
        {'.'}
      </span>
    </div>
  );
}
