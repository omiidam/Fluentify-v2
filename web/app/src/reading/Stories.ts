/* ---- mini stories (#stpanel / #stbody), in TypeScript --------------------
 * The Python-owned Stories module, moved whole: the shelf, one story with
 * its Persian under every sentence, and the words and structures worth
 * keeping, with their Persian meaning under the English word. The questions
 * were removed: Home reads the shelf through the same ports, and the level
 * check still lands here.
 * The JSON door, the panel switcher, the header
 * search wiring and the Grammar bridge arrive through the reading ports.
 */
import { fa, faP, h, ripple, shelfCard, skeleton } from './dom';
import type { ReadingPorts, StoriesDoc, Story, StoryCatalogRow } from './types';

export interface StoriesApi {
  mount(): Promise<void>;
  load(): Promise<StoriesDoc>;
  openLevel(level: string): void;
  openStory(id: string): boolean;
  catalog(): StoryCatalogRow[];
}

export function createStories(ports: ReadingPorts): StoriesApi {

const body = (): HTMLElement => document.getElementById('stbody') as HTMLElement;

let doc: StoriesDoc | null = null;
let pending: Promise<StoriesDoc> | null = null;
let view = 'list';
let filter = 'all';
let query = '';
let searchRow: HTMLElement | null = null;
const docOr = (): StoriesDoc => doc as StoriesDoc;
const tidy = (x: string) => String(x).toLowerCase()
  .replace(/[.,!?;:'"\u00ab\u00bb()\u2019]/g, ' ')
  .replace(/\s+/g, ' ').trim();

function levelOf(id: string): { en: string; fa: string } {
  const lv = (doc?.levels || []).find((l) => l.id === id);
  return lv ? lv.name : {en: id, fa: id};
}

/* One press, one ring from where the finger landed. It is the only feedback
   a card needs, and it is skipped for anyone who asked their system for
   less motion. */

/* --------------------------------------------------------------- the list - */
function renderList() {
  const wrap = body();
  wrap.replaceChildren();
  view = 'list';

  const total = docOr().stories.length;
  const search = h('input', {
    type: 'search', class: 'stsearch', value: query,
    placeholder: 'جست‌وجوی عنوان یا موضوع… / Search a title or a subject',
    'aria-label': 'جست‌وجوی داستان‌ها / Search the stories',
  });
  search.addEventListener('input', () => { query = (search as HTMLInputElement).value.trim(); paint(); });
  /* The search box is built once and moved, never rebuilt: wireSearch
     gives it the magnifier toggle and listening handlers, so a second box
     would fight the first. It sits in the panel header on the shelf and in
     the story bar beside All stories while a story is open. */
  if (!searchRow) {
    searchRow = h('div', {class: 'psearch stsearchrow'}, search);
    const tools = document.querySelector('#stpanel .ptools');
    if (tools) tools.insertBefore(searchRow, tools.querySelector('.pclose'));
    else wrap.append(searchRow);
    ports.wireSearch?.(searchRow);
  }

  const levels = h('div', {class: 'stlevels', role: 'tablist',
    'aria-label': 'سطح داستان / Story level'});
  const rows: [string, string][] = [['all', 'همه / All ' + total]];
  docOr().levels.forEach((lv) => {
    const n = docOr().stories.filter((s: Story) => s.level === lv.id).length;
    if (n) rows.push([lv.id, lv.name.fa + ' · ' + lv.name.en + ' · ' + n]);
  });
  rows.forEach(([id, label]: [string, string]) => {
    const b = h('button', {
      type: 'button', role: 'tab', class: 'stlv' + (filter === id ? ' on' : ''),
      'aria-selected': filter === id ? 'true' : 'false',
      onclick: () => {
        filter = id;
        [...levels.children].forEach((x) => {
          x.classList.toggle('on', x === b);
          x.setAttribute('aria-selected', x === b ? 'true' : 'false');
        });
        paint();
      },
    }, label);
    levels.append(b);
  });
  wrap.append(levels);

  const note = h('p', {class: 'stcount'});
  const cards = h('div', {class: 'rdlist'});
  wrap.append(note, cards);

  const needle = () => tidy(query);
  const matches = (s: Story) => {
    if (filter !== 'all' && s.level !== filter) return false;
    const q = needle();
    if (!q) return true;
    return tidy([s.title.en, s.title.fa, s.blurb.en, s.blurb.fa, s.id].join(' '))
      .includes(q);
  };

  /* The same shelf card as Reading and Books, with the story fields. */
  function storyCard(s: Story, i: number) {
    const lv = levelOf(s.level);
    return shelfCard({
      index: i,
      level: lv.fa + ' / ' + lv.en,
      titleEn: s.title.en,
      titleFa: s.title.fa,
      blurbEn: s.blurb.en,
      blurbFa: s.blurb.fa,
      faFirst: true,
      meta: s.words + ' واژه · ' + s.minutes + ' دقیقه · '
        + s.sentences + ' جمله / ' + s.words + ' words · ' + s.minutes + ' min · '
        + s.sentences + ' sentences',
      cta: 'بخوان / Read',
      ariaLabel: s.title.fa + ' — ' + s.title.en + ' — ' + lv.fa + ' / ' + lv.en + ', '
        + s.words + ' واژه / words, ' + s.minutes + ' دقیقه / minutes',
      onOpen: () => open(s.id),
    });
  }

  function paint() {
    const shown = docOr().stories.filter(matches);
    cards.replaceChildren();
    shown.forEach((s: Story, i: number) => cards.append(storyCard(s, i)));
    if (!shown.length) {
      cards.append(h('div', {class: 'stempty'},
        faP('داستانی با این واژه پیدا نشد.'),
        h('p', {class: 'rden'}, 'No story has that word.')));
    }
    note.textContent = shown.length === total ? ''
      : 'نمایش ' + shown.length + ' از ' + total + ' داستان / ' +
        shown.length + (shown.length === 1 ? ' story' : ' stories') +
        ' of ' + total;
    note.hidden = !note.textContent;
  }
  paint();

  const credit = h('p', {class: 'stcu'}, fa('منبع: '), h('span', {class: 'rden'}, docOr().credit.en + ' '));
  credit.append(h('a', {href: docOr().credit.url, target: '_blank',
    rel: 'noopener'}, 'منبع / Source'));
  wrap.append(credit);
}

/* ------------------------------------------------------------- one story -- */
function renderStory(id: string) {
  const s = docOr().stories.find((x: Story) => x.id === id);
  const wrap = body();
  wrap.replaceChildren();
  if (!s) { renderList(); return; }
  view = id;

  const back = h('button', {type: 'button', class: 'rdback',
    onclick: () => { view = 'list'; renderList(); }}, '‹ همهٔ داستان‌ها / All stories');

  /* one line: the way back to the shelf, and the shelf search toggle */
  const bar = h('div', {class: 'stbar'}, back);
  if (searchRow) bar.append(searchRow);
  wrap.append(bar);

  wrap.append(h('div', {class: 'rdhero'},
    h('h4', {}, fa(s.title.fa),
      h('span', {class: 'lvl'}, levelOf(s.level).fa + ' / ' + levelOf(s.level).en)),
    h('p', {class: 'rdhero-en rden'}, s.title.en),
    h('div', {class: 'rdherometa'},
      fa(s.words + ' واژه · ' + s.minutes + ' دقیقه خواندن · ' +
        s.chapters.length + ' فصل'),
      h('span', {class: 'rden'}, ' · ' + s.words + ' words · ' + s.minutes + ' min read · ' +
        s.chapters.length + ' chapter' + (s.chapters.length === 1 ? '' : 's')))));

  /* the story itself, sentence by sentence, with its Persian underneath */
  const story = h('div', {});
  s.chapters.forEach((ch) => {
    story.append(h('div', {class: 'stch'},
      fa(ch.title.fa), h('span', {class: 'rden'}, ch.title.en)));
    ch.pairs.forEach((p, i) => {
      story.append(h('div', {class: 'sts'},
        h('span', {class: 'n', 'aria-hidden': 'true'}, String(i + 1)),
        h('span', {class: 'tx'},
          fa(p.fa),
          h('span', {class: 'en rden', dir: 'ltr', lang: 'en'}, p.en))));
    });
  });
  wrap.append(h('div', {class: 'rdsec'},
    h('div', {class: 'rdlabel'}, fa('داستان'), h('span', {class: 'rden'}, 'The story')),
    story));

  /* vocabulary: the word, what it means, and the line it came from */
  const vocab = h('div', {});
  s.vocab.forEach((v) => {
    vocab.append(h('div', {class: 'stv'},
      h('div', {class: 'm'}, fa(v.meaning.fa)),
      h('div', {class: 'w rden'}, v.word, ' ', h('i', {}, v.pos)),
      h('div', {class: 'ex fa', dir: 'rtl', lang: 'fa'}, v.exampleFa),
      h('div', {class: 'ex rden'}, v.example)));
  });
  wrap.append(h('div', {class: 'rdsec'},
    h('div', {class: 'rdlabel'}, fa('واژگان مهم'),
      h('span', {class: 'rden'}, 'Important words')), vocab));

  const exprs = h('div', {});
  s.expressions.forEach((e) => {
    exprs.append(h('div', {class: 'stv'},
      h('div', {class: 'm'}, fa(e.meaning.fa)),
      h('div', {class: 'w rden'}, e.phrase),
      h('div', {class: 'ex fa', dir: 'rtl', lang: 'fa'}, e.exampleFa),
      h('div', {class: 'ex rden'}, e.example)));
  });
  wrap.append(h('div', {class: 'rdsec'},
    h('div', {class: 'rdlabel'}, fa('عبارت‌های کاربردی'),
      h('span', {class: 'rden'}, 'Useful expressions')), exprs));

  const at = docOr().stories.indexOf(s);
  const prev = docOr().stories[at - 1];
  const next = docOr().stories[at + 1];
  const jump = (other: Story) => {
    view = other.id;
    renderStory(other.id);
    const panel = document.getElementById('stpanel');
    if (panel) panel.scrollTop = 0;
  };

  wrap.append(h('div', {class: 'rdfoot'},
    h('button', {type: 'button', class: 'rdgo', onclick: () => { view = 'list'; renderList(); }},
      'همهٔ داستان‌ها › / All stories ›')));

  wrap.append(h('div', {class: 'stnext'},
    prev ? h('button', {type: 'button', class: 'stjump',
      onclick: (ev: MouseEvent) => window.setTimeout(() => jump(prev as Story), ripple(ev.currentTarget as HTMLElement, ev) ? 160 : 0)},
      h('span', {class: 'k'}, '‹ قبلی / Previous'),
      h('b', {}, fa(prev.title.fa), ' ', h('span', {class: 'rden'}, prev.title.en)))
      : h('span', {}),
    next ? h('button', {type: 'button', class: 'stjump next',
      onclick: (ev: MouseEvent) => window.setTimeout(() => jump(next as Story), ripple(ev.currentTarget as HTMLElement, ev) ? 160 : 0)},
      h('span', {class: 'k'}, 'بعدی / Next ›'),
      h('b', {}, fa(next.title.fa), ' ', h('span', {class: 'rden'}, next.title.en)))
      : h('span', {})));

}

function open(id: string) {
  renderStory(id);
  const panel = document.getElementById('stpanel');
  if (panel) panel.scrollTop = 0;
}

async function load() {
  if (doc) return doc;
  if (!pending) {
    pending = ports.json<StoriesDoc>('stories').then((d) => {
      doc = d;
      return d;
    });
  }
  return pending;
}

/* The shelf is empty for a moment on the first open, so the wait is drawn:
   a book whose page turns in three dimensions, a spinner and four shimmering
   slabs where the cards will land. */

async function mount() {
  const wrap = body();
  if (!wrap) return;
  if (wrap.dataset.ready) {
    if (doc) { view === 'list' ? renderList() : renderStory(view); }
    return;
  }
  wrap.replaceChildren(skeleton('Opening the stories', 'داستان‌ها باز می‌شوند…'));
  try {
    await load();
    wrap.dataset.ready = '1';
    view === 'list' ? renderList() : renderStory(view);
  } catch (e) {
    console.error('stories:', e);
    wrap.replaceChildren(h('div', {class: 'rderr'},
      fa('\u062f\u0627\u0633\u062a\u0627\u0646\u200c\u0647\u0627 \u062e\u0648\u0627\u0646\u062f\u0647 \u0646\u0634\u062f.'),
      h('span', {class: 'rden'}, ' The stories could not be read.')));
  }
}

/* Escape is the one key a panel reader expects to work. */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || view === 'list') return;
  const panel = document.getElementById('stpanel');
  if (!panel || !panel.classList.contains('open')) return;
  view = 'list';
  renderList();
});

/* The level check sends a reader to the shelf at their band. This sets the
   same filter the chips set, then lets mount() draw the list, so the chips
   and the list cannot disagree about what is being shown. */
function openLevel(level: string) {
  filter = level || 'all';
  view = 'list';
  if (doc) renderList();
}

/* Home reads the same shelf, to land the learner on a story at their level. */
function catalog() {
  if (!doc) return [];
  return docOr().stories.map((s: Story) => ({
    id: s.id, level: s.level, minutes: s.minutes || 0,
    title_en: (s.title || {}).en || '', title_fa: (s.title || {}).fa || '',
    blurb_en: (s.blurb || {}).en || '',
  }));
}
function openStory(id: string) {
  if (!doc || !doc.stories.some((s) => s.id === id)) return false;
  ports.openPanel('stpanel');
  open(id);
  return true;
}

  return { mount, load, openLevel, openStory, catalog };
}
