/* ---- mounting the reading section into the page --------------------------
 * Three panels, owned outright (the Grammar pattern): the reading strategies
 * (#rdpanel / #rdbody), the mini stories (#stpanel / #stbody) and the book
 * shelf (#bpanel / #bbooks). All three are plain scroll panels that share
 * one shelf card and one loading skeleton; the old paging frame and its
 * wrapper container are gone. The panel markup, ids, classes, CSS, storage
 * keys and data shapes are unchanged; the Python blocks are gone.
 *
 * The page still reaches all three through the old bridges, installed here
 * exactly once: window.Reading (the panel hook: mount, load, open,
 * renderList), window.Stories (Home and the level check: mount, load,
 * openLevel, openStory, catalog, progress) and window.Books (a class
 * instance, for Books.load).
 *
 * The doors into the page arrive through the reading ports: the one cached
 * JSON reader, the panel switcher, the header search wiring, the speech
 * engine, the kids flag, and the Grammar bridge — resolved lazily, because
 * Grammar mounts in the same bundle and reads window.Grammar at story-open
 * time, not here.
 */
import { BooksModule, type BooksApi } from './Books';
import { createReading, type ReadingApi } from './Reading';
import { createStories, type StoriesApi } from './Stories';
import type { ReadingPorts } from './types';

export type { BooksApi, ReadingApi, StoriesApi };

export interface ReadingSectionApi {
  reading: ReadingApi;
  stories: StoriesApi;
  books: BooksApi;
}

export function mountReading(
  win: Window,
  ports: ReadingPorts,
): ReadingSectionApi {
  const reading = createReading(ports);
  const stories = createStories(ports);
  const books = new BooksModule(ports);

  const w = win as unknown as {
    Reading?: ReadingApi;
    Stories?: StoriesApi;
    Books?: BooksApi;
  };
  w.Reading = reading;
  w.Stories = stories;
  // The old Books was a plain object holding data/bookId/lesson plus its
  // methods; the class instance keeps that shape (same fields, same load).
  w.Books = books;

  return { reading, stories, books };
}
