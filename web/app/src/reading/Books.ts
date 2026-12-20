/* ---- the book shelf (#bpanel / #bbooks), in TypeScript -------------------
 * The Python-owned Books module, moved whole: the shelf, the lessons grid,
 * the word cards and the grammar-book structure leaf. It keeps its public
 * shape (window.Books.load) and its one data door (books.json through the
 * page's cached JSON reader); the voice and the HTML escaping arrive
 * through the reading ports, so the module compiles and tests on its own.
 */
import { h, shelfCard, skeleton } from './dom';
import type { BookChapter, BookItem, BookLesson, BooksDoc, ReadingPorts } from './types';

function escapeHtmlText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export class BooksModule {
  data: BooksDoc | null = null;
  bookId: string | null = null;
  lesson: number | null = null;

  constructor(private readonly ports: ReadingPorts) {}

  box(): HTMLElement | null { return document.getElementById('bbooks'); }
  async load(): Promise<void> {
  const box = this.box();
  if (!box) return;
  if (!this.data) {
    box.replaceChildren(skeleton('Opening the books', 'کتاب‌ها باز می‌شوند…'));
    try {
      this.data = await this.ports.json<BooksDoc>('books');
    } catch (e) {
      box.innerHTML = '<div class="pblurb">The books could not be read. / <bdi class="fa" lang="fa" dir="rtl">کتاب‌ها خوانده نشدند.</bdi></div>';
      return;
    }
  }
  this.paint();
}
  paint(): void {
  const box = this.box();
  if (!box) return;
  box.innerHTML = '';
  if (!this.data) return;
  const books = this.data.books || [];
  const book = books.find((b: BookItem) => b.id === this.bookId);
  if (!book) {
    this.bookId = null;
    this.lesson = null;
    this.paintBooks(box, books);
    return;
  }
  if (this.lesson == null) this.paintLessons(box, book);
  else if (book.kind === 'grammar') this.paintStructure(box, book);
  else this.paintWords(box, book);
}

/* A grammar book teaches structures, not words, so the lesson tiles below
   name structures rather than lessons. */
  isGrammar(book: BookItem | null | undefined): boolean { return (book || {}).kind === 'grammar'; }
/* what a grammar lesson holds, for its tile and its heading */
  counts(lesson: BookLesson): string {
  const ex = (lesson.examples || []).length;
  const pr = (lesson.exercises || []).length;
  const qs = (lesson.exam || []).length;
  const one = (n: number, s: string) => n + ' ' + s + (n === 1 ? '' : 's');
  return one(ex, 'example') + ' · ' + one(pr, 'exercise') +
    (qs ? ' · ' + one(qs, 'exam question') : '');
}

/* Back one level. The English word for where you are going, then the
   Persian, isolated: "← Lessons · درس‌ها" was one text node, so the
   Persian half of it ran left to right. */
  back(en: string, fa: string, fn: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'bback';
  b.innerHTML = '← ' + escapeHtmlText(en) +
    (fa ? ' · <bdi class="fa" lang="fa" dir="rtl">' + escapeHtmlText(fa) + '</bdi>' : '');
  b.onclick = fn;
  return b;
}

/* shelf: one card per book, drawn by the same shelf builder as Reading
   and Mini stories */
  paintBooks(box: HTMLElement, books: BookItem[]): void {
  if (!books.length) {
    box.innerHTML = '<div class="pblurb">No book is in the library yet. / <bdi class="fa" lang="fa" dir="rtl">هنوز کتابی در کتابخانه نیست.</bdi></div>';
    return;
  }
  const list = h('div', {class: 'rdlist'});
  books.forEach((book, i) => {
    const n = (book.lessons || []).length;
    const grammar = this.isGrammar(book);
    const meta = n + ' ' + (grammar ? 'structure' : 'lesson') + (n === 1 ? '' : 's') +
      (book.author ? ' · ' + book.author : '');
    const blurb = book.edition || (book.author ? 'by ' + book.author : '');
    list.append(shelfCard({
      index: i,
      level: grammar ? 'Grammar book' : 'Word book',
      titleEn: book.title,
      titleFa: book.title_fa,
      blurbEn: blurb,
      meta,
      cta: 'Open',
      ariaLabel: book.title + (book.title_fa ? ' — ' + book.title_fa : ''),
      onOpen: () => {
        this.bookId = book.id;
        this.lesson = null;
        this.paint();
      },
    }));
  });
  box.appendChild(list);
}

/* one book: its lessons */
  paintLessons(box: HTMLElement, book: BookItem): void {
  box.appendChild(this.back('Books', 'کتاب‌ها', () => {
    this.bookId = null;
    this.lesson = null;
    this.paint();
  }));
  const head = document.createElement('div');
  head.className = 'bhead2';
  head.dir = 'ltr';
  head.textContent = book.title;
  box.appendChild(head);
  if (this.isGrammar(book)) this.paintChapters(box, book);
  else {
    const list = document.createElement('div');
    list.className = 'bgrid';
    (book.lessons).forEach((lesson) => {
      list.appendChild(this.lessonTile(book, lesson));
    });
    box.appendChild(list);
  }
}

/* one tile on the lessons grid: the chart number and its heading, the
   Persian heading under it, and what the structure holds */
  lessonTile(book: BookItem, lesson: BookLesson): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'blesson';
  const name = document.createElement('span');
  name.className = 'bn';
  name.dir = 'ltr';
  // a book that numbers its charts is read chart first, like its contents
  // page: "1-2" then the heading it belongs to
  name.textContent = (lesson.section ? lesson.section + '  ' : '') +
    (lesson.title || ('Lesson ' + lesson.n));
  b.appendChild(name);
  if (lesson.title_fa) {
    const fa = document.createElement('span');
    fa.className = 'bfa';
    fa.dir = 'rtl';
    fa.lang = 'fa';
    fa.textContent = lesson.title_fa;
    b.setAttribute('aria-label', name.textContent + ' — ' + lesson.title_fa);
    b.appendChild(fa);
  }
  const n = document.createElement('span');
  n.className = 'n';
  n.textContent = this.isGrammar(book)
    ? this.counts(lesson)
    : (lesson.words || []).length + ' words';
  b.appendChild(n);
  b.onclick = () => {
    this.lesson = lesson.n;
    this.paint();
    const p = this.box();
    if (p) p.scrollTop = 0;
  };
  return b;
}

/* A grammar book is read chapter by chapter, so the panel is built the way
   the book is printed: one section per chapter, the charts it covers inside
   it. The chapter name comes from the book's own contents list, and the
   charts are grouped in the order they were written, not re-sorted here. */
  paintChapters(box: HTMLElement, book: BookItem): void {
  const names = new Map((book.chapters || []).map((c) => [c.n, c]));
  const groups: { n: number; lessons: BookLesson[] }[] = [];
  (book.lessons).forEach((lesson) => {
    const found = String(lesson.chapter || '').match(/\d+/);
    const n = found ? Number(found[0]) : 0;
    let group = groups[groups.length - 1];
    if (!group || group.n !== n) {
      group = {n, lessons: []};
      groups.push(group);
    }
    group.lessons.push(lesson);
  });
  const shelf = document.createElement('div');
  shelf.className = 'bchapters';
  groups.forEach((group) => {
    const meta: BookChapter = names.get(group.n) || { n: group.n };
    const section = document.createElement('section');
    section.className = 'bchapter';
    const head = document.createElement('div');
    head.className = 'bchhead';
    head.dir = 'ltr';
    const chip = document.createElement('span');
    chip.className = 'bchn';
    chip.textContent = 'Chapter ' + group.n;
    head.appendChild(chip);
    const title = document.createElement('b');
    title.className = 'bcht';
    title.textContent = meta.title || '';
    head.appendChild(title);
    const count = document.createElement('span');
    count.className = 'bchc';
    const many = group.lessons.length === 1 ? ' structure' : ' structures';
    count.textContent = group.lessons.length + many;
    head.appendChild(count);
    section.appendChild(head);
    if (meta.title_fa) {
      const fa = document.createElement('div');
      fa.className = 'bchfa';
      fa.dir = 'rtl';
      fa.lang = 'fa';
      fa.textContent = meta.title_fa;
      section.appendChild(fa);
    }
    const grid = document.createElement('div');
    grid.className = 'bgrid';
    group.lessons.forEach((lesson: BookLesson) => grid.appendChild(this.lessonTile(book, lesson)));
    section.appendChild(grid);
    shelf.appendChild(section);
  });
  box.appendChild(shelf);
}

/* one lesson: the words, each with meaning, definition and examples */
  paintWords(box: HTMLElement, book: BookItem): void {
  const lesson = (book.lessons).find((l) => l.n === this.lesson);
  if (!lesson) {
    this.lesson = null;
    this.paintLessons(box, book);
    return;
  }
  this.ports.remember?.('bpanel', book.title + ' · ' + (lesson.title || ('Lesson ' + lesson.n)), lesson.title_fa || '');
  // one sticky row instead of a back button and then a heading that scrolls
  // away: the lesson is twelve cards long on a phone
  const bar = document.createElement('div');
  bar.className = 'bstick';
  bar.appendChild(this.back('Lessons', 'درس‌ها', () => {
    this.lesson = null;
    this.paint();
  }));
  const crumb = document.createElement('span');
  crumb.className = 'bcrumb';
  crumb.textContent = book.title + ' · ' +
    (lesson.title || ('Lesson ' + lesson.n));
  bar.appendChild(crumb);
  const count = document.createElement('span');
  count.className = 'bnum';
  count.textContent = (lesson.words || []).length + ' words';
  bar.appendChild(count);
  box.appendChild(bar);

  const list = document.createElement('div');
  list.className = 'bwords';
  (lesson.words || []).forEach((w, index) => {
    const card = document.createElement('div');
    card.className = 'bword';

    const h = document.createElement('div');
    h.className = 'bwh';
    h.dir = 'ltr';
    const num = document.createElement('span');
    num.className = 'bnum';
    num.textContent = String(index + 1);
    num.setAttribute('aria-hidden', 'true');
    h.appendChild(num);
    const word = document.createElement('b');
    word.textContent = w.word;
    h.appendChild(word);
    if (w.ipa) {
      const ipa = document.createElement('span');
      ipa.className = 'ipa';
      ipa.textContent = w.ipa;
      h.appendChild(ipa);
    }
    if (w.pos) {
      const pos = document.createElement('i');
      pos.className = 'pos';
      pos.textContent = w.pos;
      h.appendChild(pos);
    }
    // a book that teaches in days says which day the word belongs to
    if (w.day) {
      const day = document.createElement('span');
      day.className = 'bday';
      day.textContent = 'Day ' + w.day;
      h.appendChild(day);
    }
    const say = document.createElement('button');
    say.type = 'button';
    say.className = 'bsay';
    say.title = 'Say it — بشنو';
    say.setAttribute('aria-label', 'Say ' + w.word);
    say.textContent = '🔊';
    say.onclick = () => this.ports.speak(w.word);
    h.appendChild(say);
    const bm = this.ports.bookmark?.({en: w.word, fa: w.fa || '', level: ''});
    if (bm) { bm.classList.add('rv-inline'); h.appendChild(bm); }
    card.appendChild(h);

    if (w.fa) {
      const fa = document.createElement('div');
      fa.className = 'bfa';
      fa.dir = 'rtl';
      fa.lang = 'fa';
      fa.textContent = w.fa;
      card.appendChild(fa);
    }
    if (w.def_en) {
      const def = document.createElement('div');
      def.className = 'bdef';
      def.dir = 'ltr';
      def.textContent = w.def_en;
      card.appendChild(def);
    }
    const examples = w.examples || [];
    if (examples.length) {
      const ul = document.createElement('ul');
      ul.className = 'bex';
      examples.forEach((sentence) => {
        const li = document.createElement('li');
        li.dir = 'ltr';
        const play = document.createElement('button');
        play.type = 'button';
        play.textContent = '▶';
        play.title = 'Hear the sentence — شنیدن جمله';
        play.setAttribute('aria-label', 'Hear: ' + sentence);
        play.onclick = () => this.ports.speak(sentence);
        const line = document.createElement('span');
        line.textContent = sentence;
        li.append(play, line);
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }
    list.appendChild(card);
  });
  box.appendChild(list);
}

/* one structure: the rule and its form, examples of it in both languages,
   then something to do. A grammar book has no third depth below this, so
   this is the leaf the whole panel ends on. Answers stay folded behind a
   button: a learner who wants to try a gap-fill first should not read the
   answer on the way past. */
  paintStructure(box: HTMLElement, book: BookItem): void {
  const lesson = (book.lessons).find((l) => l.n === this.lesson);
  if (!lesson) {
    this.lesson = null;
    this.paintLessons(box, book);
    return;
  }
  const bar = document.createElement('div');
  bar.className = 'bstick';
  // back to the chapter this chart belongs to, not to a flat list of forty
  bar.appendChild(this.back('Chapters', 'فصل‌ها', () => {
    this.lesson = null;
    this.paint();
  }));
  const crumb = document.createElement('span');
  crumb.className = 'bcrumb';
  crumb.textContent = book.title + ' · ' +
    (lesson.chapter ? lesson.chapter + ' · ' : '') +
    (lesson.title || ('Structure ' + lesson.n));
  bar.appendChild(crumb);
  const count = document.createElement('span');
  count.className = 'bnum';
  count.textContent = (lesson.examples || []).length + ' examples';
  bar.appendChild(count);
  box.appendChild(bar);

  const card = document.createElement('div');
  card.className = 'bword bstruct';

  const h = document.createElement('div');
  h.className = 'bwh';
  h.dir = 'ltr';
  const num = document.createElement('span');
  num.className = 'bnum';
  num.textContent = String(lesson.n);
  num.setAttribute('aria-hidden', 'true');
  h.appendChild(num);
  const title = document.createElement('b');
  title.textContent = lesson.title || ('Structure ' + lesson.n);
  h.appendChild(title);
  if (lesson.chapter) {
    const ch = document.createElement('span');
    ch.className = 'bchap';
    // the book calls its numbered sections charts, and that is the name a
    // learner will look for when they go back to the printed page
    ch.textContent = /\d-\d/.test(lesson.section || '')
      ? 'Chart ' + lesson.section
      : lesson.chapter;
    h.appendChild(ch);
  }
  card.appendChild(h);

  const faLine = (text: string, cls: string) => {
    const el = document.createElement('div');
    el.className = cls;
    el.dir = 'rtl';
    el.lang = 'fa';
    el.textContent = text;
    return el;
  };
  if (lesson.title_fa) card.appendChild(faLine(lesson.title_fa, 'bfa'));
  if (lesson.use_en) {
    const use = document.createElement('div');
    use.className = 'bdef';
    use.dir = 'ltr';
    use.textContent = lesson.use_en;
    card.appendChild(use);
  }
  if (lesson.use_fa) card.appendChild(faLine(lesson.use_fa, 'bfa'));
  if (lesson.form_en) {
    const form = document.createElement('div');
    form.className = 'bform';
    form.dir = 'ltr';
    form.textContent = lesson.form_en;
    card.appendChild(form);
  }

  const label = (labelEn: string, labelFa: string) => {
    const el = document.createElement('div');
    el.className = 'blabel';
    el.innerHTML = escapeHtmlText(labelEn) +
      (labelFa ? ' <bdi class="fa" lang="fa" dir="rtl">' + escapeHtmlText(labelFa) + '</bdi>' : '');
    return el;
  };

  const examples = lesson.examples || [];
  if (examples.length) {
    card.appendChild(label('Examples', 'مثال‌ها'));
    const group = document.createElement('div');
    group.className = 'bexg';
    examples.forEach((ex) => {
      const row = document.createElement('div');
      row.className = 'bexrow';
      const en = document.createElement('div');
      en.className = 'en';
      en.dir = 'ltr';
      const play = document.createElement('button');
      play.type = 'button';
      play.textContent = '▶';
      play.title = 'Hear the sentence — شنیدن جمله';
      play.setAttribute('aria-label', 'Hear: ' + ex.en);
      play.onclick = () => this.ports.speak(ex.en);
      const line = document.createElement('span');
      line.textContent = ex.en;
      en.append(play, line);
      row.appendChild(en);
      if (ex.fa) row.appendChild(faLine(ex.fa, 'fa'));
      group.appendChild(row);
    });
    card.appendChild(group);
  }

  const exercises = lesson.exercises || [];
  if (exercises.length) {
    card.appendChild(label('Exercises', 'تمرین‌ها'));
    exercises.forEach((item, index) => {
      const r = document.createElement('div');
      r.className = 'bexr';
      const q = document.createElement('div');
      q.className = 'q';
      q.dir = 'ltr';
      const n = document.createElement('span');
      n.className = 'num';
      n.textContent = (index + 1) + '.';
      q.append(n, document.createTextNode(' ' + item.prompt));
      r.appendChild(q);
      r.appendChild(this.answer(item.answer, item.why_en, item.why_fa));
      card.appendChild(r);
    });
  }

  const exam = lesson.exam || [];
  if (exam.length) {
    card.appendChild(label('Exam', 'آزمون'));
    exam.forEach((item, index) => {
      const r = document.createElement('div');
      r.className = 'bexr';
      const q = document.createElement('div');
      q.className = 'q';
      q.dir = 'ltr';
      const n = document.createElement('span');
      n.className = 'num';
      n.textContent = (index + 1) + '.';
      q.append(n, document.createTextNode(' ' + item.q));
      r.appendChild(q);
      const opts = document.createElement('div');
      opts.className = 'opts';
      opts.dir = 'ltr';
      (item.options || []).forEach((option) => {
        const o = document.createElement('span');
        o.className = 'opt';
        o.textContent = option;
        opts.appendChild(o);
      });
      r.appendChild(opts);
      r.appendChild(this.answer(item.answer, item.why_en, item.why_fa));
      card.appendChild(r);
    });
  }
  box.appendChild(card);
}

/* the folded answer of one exercise or exam question */
  answer(text: string | undefined, whyEn: string | undefined, whyFa: string | undefined): HTMLElement {
  const wrap = document.createElement('div');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'peek';
  btn.setAttribute('aria-expanded', 'false');
  const ans = document.createElement('div');
  ans.className = 'ans';
  ans.dir = 'ltr';
  ans.setAttribute('hidden', '');
  const key = document.createElement('b');
  key.textContent = text || '—';
  ans.appendChild(key);
  if (whyEn) {
    const why = document.createElement('div');
    why.textContent = whyEn;
    ans.appendChild(why);
  }
  if (whyFa) {
    const why = document.createElement('div');
    why.className = 'why-fa';
    why.dir = 'rtl';
    why.lang = 'fa';
    why.textContent = whyFa;
    ans.appendChild(why);
  }
  const paint = (open: boolean) => {
    btn.innerHTML = escapeHtmlText(open ? 'Hide the answer' : 'Show the answer') +
      ' · <bdi class="fa" lang="fa" dir="rtl">' +
      escapeHtmlText(open ? 'پنهان کن' : 'پاسخ') + '</bdi>';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  paint(false);
  btn.onclick = () => {
    const open = ans.hasAttribute('hidden');
    if (open) ans.removeAttribute('hidden');
    else ans.setAttribute('hidden', '');
    paint(open);
  };
  wrap.append(btn, ans);
  return wrap;
}

}

export interface BooksApi {
  load(): Promise<void>;
  paint(): void;
}
