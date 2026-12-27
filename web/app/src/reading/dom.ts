/* ---- the small DOM helpers the reading panels share ---------------------
 * h(), fa(), faP() and ripple() were copied into each Python-owned module
 * (Reading, Stories) because the page had no shared helper. They are one
 * file now; the behaviour is the old behaviour, word for word.
 */

export type DomChild = Node | string | number | null | undefined | false | DomChild[];

export function h(
  tag: string,
  props: Record<string, unknown> | null,
  ...kids: DomChild[]
): HTMLElement {
  const node = document.createElement(tag);
  Object.entries(props || {}).forEach(([k, v]) => {
    if (v === null || v === undefined || v === false) return;
    if (k === 'class') node.className = v as string;
    else if (k === 'html') node.innerHTML = v as string;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v as EventListener);
    else node.setAttribute(k, v === true ? '' : (v as string));
  });
  kids.flat().forEach((kid) => {
    if (kid === null || kid === undefined || kid === false) return;
    node.append(kid && (kid as Node).nodeType ? (kid as Node) : document.createTextNode(String(kid)));
  });
  return node;
}

/* Persian always in its own isolated run, never bare inside an English line */
export function fa(text: string, cls?: string): HTMLElement {
  return h('span', { class: (cls || '') + ' fa', dir: 'rtl', lang: 'fa' }, text);
}

export function faP(text: string, cls?: string): HTMLElement {
  return h('p', { class: (cls || '') + ' fa', dir: 'rtl', lang: 'fa' }, text);
}

/* One press, one ring from where the finger landed; skipped when the system
   asks for less motion. The reader opens a beat later so it is seen. */
export function ripple(el: HTMLElement, ev?: MouseEvent | KeyboardEvent): boolean {
  if (window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const box = el.getBoundingClientRect();
  const size = Math.max(box.width, box.height) * 2;
  const cx = ev && 'clientX' in ev && Number.isFinite(ev.clientX) ? ev.clientX : box.left + box.width / 2;
  const cy = ev && 'clientY' in ev && Number.isFinite(ev.clientY) ? ev.clientY : box.top + box.height / 2;
  const dot = h('span', { class: 'stripple', 'aria-hidden': 'true' });
  dot.style.width = dot.style.height = size + 'px';
  dot.style.left = (cx - box.left) + 'px';
  dot.style.top = (cy - box.top) + 'px';
  el.append(dot);
  window.setTimeout(() => dot.remove(), 620);
  return true;
}

/* One shelf card for Reading, Mini stories and Books: the same slab, the
   same number, eyebrow, English title, Persian line, divider, meta row and
   ghost call to action. Every shelf uses this builder so the three panels
   cannot drift apart again. */
export interface ShelfCardOptions {
  index: number;
  level?: string;
  titleEn: string;
  titleFa?: string;
  blurbEn?: string;
  blurbFa?: string;
  meta?: string;
  state?: string;
  cta?: string;
  done?: boolean;
  locked?: boolean;
  image?: string;
  imageAlt?: string;
  ariaLabel: string;
  onOpen: () => void;
}

const LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/></svg>';

export function shelfCard(o: ShelfCardOptions): HTMLElement {
  const go = o.onOpen;
  const locked = o.locked === true;
  const image = o.image
    ? h('span', {class: 'rdshot'},
        h('img', {src: o.image, alt: o.imageAlt || '', decoding: 'async'}))
    : null;
  const action = locked
    ? h('span', {class: 'lockbadge', 'aria-hidden': 'true', html: LOCK_SVG + '<span>Premium</span>'})
    : h('span', {class: 'rdstart'}, o.cta || 'Open',
        h('i', {'aria-hidden': 'true'}, '→'));
  const body = [
    h('span', {class: 'rdnum', 'aria-hidden': 'true'},
      o.done ? '✓' : String(o.index + 1)),
    h('span', {class: 'rdmain'},
      o.level ? h('span', {class: 'rdeyebrow'},
        h('span', {class: 'lvl'}, o.level)) : null,
      h('span', {class: 'rdname'},
        h('b', {}, o.titleEn),
        o.titleFa ? fa(o.titleFa, 'rdnamefa') : null),
      o.blurbEn ? h('span', {class: 'rdblurb'}, o.blurbEn) : null,
      o.blurbFa ? fa(o.blurbFa, 'rdblurb') : null,
      h('span', {class: 'rdmeta'},
        h('span', {class: 'rdfacts'}, o.meta || ''),
        o.state ? h('span', {class: 'rdstate'}, o.state) : null)),
    action,
  ];
  const card = h('div', {
    class: 'rdcard' + (o.done ? ' done' : '') + (locked ? ' is-locked' : '') +
      (image ? ' has-hero' : ''),
    role: 'button', tabindex: '0',
    'aria-label': o.ariaLabel,
    ...(locked ? {'data-locked': 'true'} : {}),
  },
    image,
    image ? h('span', {class: 'rdbody'}, body) : body);
  card.addEventListener('click', (ev) => {
    window.setTimeout(go, ripple(card, ev) ? 160 : 0);
  });
  card.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar') {
      ev.preventDefault();
      window.setTimeout(go, ripple(card) ? 160 : 0);
    }
  });
  return card;
}

/* The wait all three shelves draw while their file arrives: a book whose
   page turns in three dimensions, a spinner and four shimmering slabs. */
export function skeleton(textEn: string, textFa: string): HTMLElement {
  const box = h('div', { class: 'stload', role: 'status', 'aria-live': 'polite' });
  box.append(h('div', { class: 'stflip', 'aria-hidden': 'true' },
    h('i', { class: 'leaf l1' }),
    h('i', { class: 'leaf l2' }),
    h('b', { class: 'spine' })));
  box.append(h('p', { class: 'stloadtxt' },
    h('span', { class: 'stspin', 'aria-hidden': 'true' }),
    h('span', {}, textEn + '… '),
    fa(textFa)));
  const shelf = h('div', { class: 'stshelf', 'aria-hidden': 'true' });
  for (let i = 0; i < 4; i += 1) {
    shelf.append(h('div', { class: 'stbone' },
      h('i', { class: 'dot' }),
      h('div', { class: 'lines' },
        h('i', { class: 'l-a' }),
        h('i', { class: 'l-b' }),
        h('i', { class: 'l-c' }))));
  }
  box.append(shelf);
  return box;
}
