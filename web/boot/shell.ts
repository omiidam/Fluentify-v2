/* The loading page's own markup and stylesheet.
 *
 * The overlay, its card and both of their stylesheets lived in webapp.py's page
 * template, which is a Python string: no formatter, no linter, no check that
 * the rule a comment describes is the rule written. They live here now, beside
 * the module that drives them, and tools/build_boot.py writes them out as
 * web/boot/boot.html and web/boot/boot.css for the page to inline.
 *
 * Both of them are still inlined as markup and CSS rather than injected by the
 * script: the loader has to be in the first frame a phone paints, and an
 * overlay created after the first long frame is exactly the blank screen it
 * exists to cover.
 *
 * The adults' card is the reference composition: one frosted sheet over a warm
 * peach-and-mint wash, the mascot in a lit well inside a green-to-gold ring,
 * a green-into-gold wordmark, the three tiles, and a book rule under the bar.
 * The palette is the app's own ladder; the greens and golds are boot-local
 * tokens declared on .boot and answered again by the dark block, so the card
 * is drawn twice from one set of rules.
 */

export const BOOT_CSS = `
  /* ---- the boot screen ----
     Shown on every cold start, before anything else paints. It is in the
     markup rather than added by script on purpose: the boot reads about a
     megabyte of JSON, and a script-added overlay arrives after the first
     long frame - which is the blank screen it was meant to cover.

     The composition is a lit glass card floating over a warm wash, rather
     than a logo on an empty field. Everything that moves is transform- or
     opacity-only, so the six seconds this is on screen do not compete with
     the JSON reads behind it for the phone's main thread.

     It always goes away. Three ways out, because a loader that cannot be
     dismissed is the one bug worse than no loader at all: the boot finishing,
     a window error, and a deadline that fires whatever happened in between.
  */
  .boot {
    position: fixed; inset: 0; z-index: 9998;
    display: flex;
    overflow: hidden; isolation: isolate;
    padding: max(14px, env(safe-area-inset-top)) 14px
             max(14px, env(safe-area-inset-bottom));
    /* Solid first, gradients second. A background made only of gradients is
       transparent until those gradients rasterise, so the very first frame of
       the cold start showed the page's own field, not this screen's; the
       colour underneath is the gradient's own middle stop, so a late raster
       is invisible rather than a flash of something else. */
    background-color: var(--surf-3);
    background-image:
      radial-gradient(70% 46% at 4% 6%, var(--boot-wash-a) 0%, transparent 68%),
      radial-gradient(72% 50% at 102% 22%, var(--boot-wash-b) 0%, transparent 70%),
      radial-gradient(80% 46% at 46% 106%, var(--boot-wash-c) 0%, transparent 72%),
      linear-gradient(168deg, var(--surf-2) 0%, var(--surf-3) 52%, var(--surf-3) 100%);
    transition: opacity .4s cubic-bezier(.22,1,.36,1), visibility .4s;

    /* ---- the boot's own palette -----------------------------------------
       Peach, mint and gold washes, a glass sheet, a lit well, and the one
       gradient the eye lands on: the wordmark, spring green into gold. These
       are local to the loading page - the app's ladder supplies the field,
       the inks and the lines - and the dark block below answers every one of
       them, so no colour here is written once and hoped to fit both themes. */
    --boot-wash-a: rgba(255, 205, 130, .55);
    --boot-wash-b: rgba(150, 205, 132, .58);
    --boot-wash-c: rgba(255, 196, 84, .42);
    --boot-card-solid: rgba(255, 252, 239, .55);
    --boot-card-1: rgba(255, 253, 244, .62);
    --boot-card-2: rgba(250, 249, 233, .42);
    --boot-card-3: rgba(238, 246, 226, .40);
    --boot-card-line: rgba(255, 255, 255, .85);
    --boot-card-shadow: 0 50px 90px -34px rgba(120, 92, 34, .40),
      0 1px 0 rgba(255, 255, 255, .95) inset;
    --boot-sheen: rgba(255, 255, 255, .30);
    --boot-well: radial-gradient(circle at 34% 24%, #ffffff, #fdf6e4 55%, #f0e7cf 100%);
    --boot-well-shadow: inset 0 0 0 1px rgba(255, 255, 255, .90),
      inset 0 -14px 26px rgba(205, 185, 140, .30),
      0 10px 26px -10px rgba(120, 95, 40, .35);
    --boot-name-a: #3f6f1c; --boot-name-b: #62851f;
    --boot-name-c: #a8931c; --boot-name-d: #eeb036;
    --boot-track-bg: linear-gradient(180deg, rgba(238, 231, 208, .95),
      rgba(228, 220, 196, .90));
    --boot-track-line: rgba(255, 255, 255, .70);
    --boot-fill: linear-gradient(90deg, #4f8f33 0%, #7db83a 34%,
      #b5c02f 62%, #e3a72c 100%);
    --boot-fill-glow: rgba(150, 190, 60, .45);

    /* ---- the adults' title page -----------------------------------------
       Its own palette, because it is its own picture: a field of light, one
       sheet of glass, a book of cream paper, the two inks that sit on paper,
       and the gold that draws every line. The dark block below answers each
       one of them, so no colour is written once and hoped to fit both
       themes. */
    --bm-sky: var(--bg1);
    --bm-sky-2: var(--bg2);
    --bm-sky-3: var(--bg3);
    --bm-wash-1: rgba(232, 191, 95, .32);
    --bm-wash-2: rgba(180, 198, 176, .34);
    --bm-wash-3: rgba(212, 225, 237, .42);
    --bm-orb-1: rgba(232, 191, 95, .28);
    --bm-orb-2: rgba(150, 185, 165, .24);
    --bm-orb-3: rgba(150, 175, 200, .20);
    --bm-orb-4: rgba(235, 226, 183, .32);
    --bm-geo-line: rgba(43, 48, 73, .09);
    --bm-ink: var(--ink-1);
    --bm-glass: rgba(255, 255, 255, .58);
    --bm-glass-2: rgba(255, 255, 255, .30);
    --bm-glass-line: rgba(255, 255, 255, .90);
    --bm-glass-inner: rgba(43, 48, 73, .06);
    --bm-glass-edge: rgba(255, 255, 255, .75);
    --bm-glass-shadow: rgba(90, 70, 30, .35);
    --bm-brand-a: var(--ink-1);
    --bm-brand-b: var(--gold-ink);
    --bm-brand-c: var(--gold2);
    --bm-tag: var(--ink-3);
    --bm-gold-line-strong: rgba(138, 90, 0, .55);
    --bm-gold-bright: #f7e6bd;
    --bm-paper: #f7f1e1;
    --bm-deep: #1f2a44;
    --bm-soft: #55525e;
    --bm-label: var(--gold-ink);
    --bm-phon: var(--ink-3);
    --bm-quote: #1e2140;
    --bm-accent: #8a2f4a;
    --bm-page-rule: rgba(185, 155, 100, .60);
    --bm-pn: #9a917e;
    --bm-cover: linear-gradient(135deg, #2c4a6d, #1a3148 60%, #2a4260);
    --bm-cover-line: rgba(190, 152, 86, .55);
    --bm-cover-shade: rgba(0, 0, 0, .35);
    --bm-stack: repeating-linear-gradient(180deg, #e7dfcd 0 2px, #cfc6b0 2px 3px);
    --bm-dot: rgba(90, 70, 40, .10);
    --bm-gutter: rgba(60, 40, 10, .26);
    --bm-leaf-shade: rgba(0, 0, 0, .32);
    --bm-cast: rgba(0, 0, 0, .40);
    --bm-book-shadow: rgba(90, 70, 30, .45);
    --bm-spine: linear-gradient(90deg, rgba(0, 0, 0, .35), rgba(255, 255, 255, .55), rgba(0, 0, 0, .35));
    --bm-tile: rgba(255, 255, 255, .50);
    --bm-tile-line: rgba(255, 255, 255, .85);
    --bm-tile-edge: rgba(255, 255, 255, .80);
    --bm-tile-ink: var(--ink-2);
    --bm-tile-gold: var(--gold-ink);
    --bm-tile-blue: var(--ice-ink);
    --bm-globe-a: #d8eefc;
    --bm-globe-b: #4d8ec4;
    --bm-globe-c: #12324f;
    --bm-globe-glow: rgba(90, 150, 200, .40);
    --bm-globe-land: rgba(60, 120, 100, .55);
    --bm-globe-line: rgba(255, 255, 255, .45);
    --bm-msg: var(--ink-3);
    --bm-count: var(--ink-1);
    --bm-count-bg: linear-gradient(180deg, var(--surf-1), var(--surf-2));
    --bm-count-line: var(--line2);
    --bm-count-edge: var(--edge-light);
    --bm-track: rgba(43, 48, 73, .12);
    --bm-track-shade: rgba(43, 48, 73, .10);
    --bm-sheen: rgba(255, 255, 255, .75);
    --bm-fill-a: var(--green-ink);
    --bm-fill-b: var(--gold-ink);
    --bm-fill-c: var(--gold2);
    --bm-fill-glow: color-mix(in srgb, var(--gold-line) 45%, transparent);
    --bm-trail: rgba(160, 126, 62, .55);
    --bm-dust-a: rgba(60, 90, 140, .35);
    --bm-dust-b: rgba(150, 118, 50, .45);
  }
  .boot.gone { opacity: 0; visibility: hidden; pointer-events: none; }

  /* The same palette, read against graphite: the washes drop to a fifth of
     their strength, the glass to single-digit white, and the greens and golds
     lift toward the light so the card keeps its shape at 1am. A shadow on a
     dark field shows nothing, so the dark card is held by its edge instead. */
  [data-theme="dark"] .boot {
    --boot-wash-a: rgba(226, 176, 88, .20);
    --boot-wash-b: rgba(126, 196, 96, .22);
    --boot-wash-c: rgba(96, 150, 110, .16);
    --boot-card-solid: rgba(37, 42, 53, .58);
    --boot-card-1: rgba(255, 255, 255, .075);
    --boot-card-2: rgba(255, 255, 255, .028);
    --boot-card-3: rgba(255, 255, 255, .055);
    --boot-card-line: rgba(255, 255, 255, .11);
    --boot-card-shadow: 0 50px 90px -34px rgba(0, 0, 0, .80),
      0 1px 0 rgba(255, 255, 255, .09) inset;
    --boot-sheen: rgba(255, 255, 255, .10);
    --boot-well: radial-gradient(circle at 34% 24%, #3a4030, #262a24 58%, #1b1e1a 100%);
    --boot-well-shadow: inset 0 0 0 1px rgba(255, 255, 255, .10),
      inset 0 -14px 26px rgba(0, 0, 0, .45),
      0 10px 26px -10px rgba(0, 0, 0, .60);
    --boot-name-a: #9ed36a; --boot-name-b: #c2d75d;
    --boot-name-c: #e4bc58; --boot-name-d: #f9cf7a;
    --boot-track-bg: linear-gradient(180deg, rgba(255, 255, 255, .10),
      rgba(255, 255, 255, .05));
    --boot-track-line: rgba(255, 255, 255, .10);
    --boot-fill: linear-gradient(90deg, #6fae52 0%, #9ccc58 34%,
      #d0c453 62%, #efb45a 100%);
    --boot-fill-glow: rgba(150, 200, 90, .35);
    /* the title page at night: the same book, a field of ink, and every wash
       pulled down to a tint so the gold is the only light source */
    --bm-sky: #0B0D12;
    --bm-sky-2: #0B0D12;
    --bm-sky-3: #10131A;
    --bm-wash-1: transparent;
    --bm-wash-2: transparent;
    --bm-wash-3: transparent;
    --bm-orb-1: transparent;
    --bm-orb-2: transparent;
    --bm-orb-3: transparent;
    --bm-orb-4: transparent;
    --bm-geo-line: rgba(255, 255, 255, .04);
    --bm-ink: #F1F0F3;
    --bm-glass: #151923;
    --bm-glass-2: #151923;
    --bm-glass-line: rgba(255, 255, 255, .07);
    --bm-glass-inner: rgba(255, 255, 255, .04);
    --bm-glass-edge: rgba(255, 255, 255, .10);
    --bm-glass-shadow: rgba(0, 0, 0, .45);
    --bm-brand-a: #F1F0F3;
    --bm-brand-b: #E6BF73;
    --bm-brand-c: #C99A45;
    --bm-tag: #9698A5;
    --bm-gold-line-strong: rgba(255, 255, 255, .12);
    --bm-gold-bright: #F1F0F3;
    --bm-msg: #9698A5;
    --bm-count: #F1F0F3;
    --bm-count-bg: #151923;
    --bm-count-line: rgba(255, 255, 255, .07);
    --bm-count-edge: rgba(255, 255, 255, .10);
    --bm-track: rgba(255, 255, 255, .07);
    --bm-track-shade: rgba(0, 0, 0, .40);
    --bm-tile: #151923;
    --bm-tile-line: rgba(255, 255, 255, .07);
    --bm-tile-edge: rgba(255, 255, 255, .10);
    --bm-tile-ink: #F1F0F3;
    --bm-tile-gold: #E6BF73;
    --bm-tile-blue: #9DB7F5;
    --bm-fill-a: #3E5485;
    --bm-fill-b: #5B78B5;
    --bm-fill-c: #9DB7F5;
    --bm-fill-glow: rgba(91, 120, 181, .40);
    --bm-trail: rgba(217, 191, 140, .65);
    --bm-dust-a: rgba(170, 205, 255, .60);
    --bm-dust-b: rgba(217, 191, 140, .60);
  }

  /* The card is most of the screen on purpose. A loader that is a small badge
     in the middle of a large field reads as a stalled page; one that fills the
     frame, names the section it is on and shows how much is left reads as
     work in progress. It is measured from its own contents, so a phone that
     is shorter than the design turns its padding down (see the media query at
     the end) rather than clipping the foot. */
  .boot-in {
    position: relative; z-index: 1; margin: auto;
    width: min(100%, 420px);
    display: flex; flex-direction: column; align-items: center;
    gap: 16px;
    padding: 40px 24px 22px;
    border-radius: 34px;
    /* The same two-step as the backdrop, for the same reason: the card has to
       be a rounded rect in its first raster, and a gradient alone is not
       opaque until it has been rasterised. The colour under the glass is the
       raised surface; the three gradient stops are what make it glass. */
    background-color: var(--boot-card-solid);
    background-image: linear-gradient(168deg, var(--boot-card-1),
      var(--boot-card-2) 56%, var(--boot-card-3));
    border: 1px solid var(--boot-card-line);
    backdrop-filter: blur(30px) saturate(150%);
    -webkit-backdrop-filter: blur(30px) saturate(150%);
    overflow: hidden;
    /* No entrance animation. It was a .72s rise-and-settle, and it cost the
       first frame the whole card's contents: a transform animation promotes
       the card to its own compositor layer, and on a cold renderer that layer
       rasterises a frame after the backdrop - the phone showed a rounded rect
       with nothing in it, then the fox, the wordmark and a bar at 0%. The
       loading screen is the first thing anyone sees; it arrives complete. */
  }
  /* The card's drop shadow - a 90px blur under a 420px rounded rect - is its
     most expensive paint, and the part of the card the eye reads last. Like
     the sweep below, it is added one frame after the card has painted. */
  html.boot-lit .boot-in {
    box-shadow: var(--boot-card-shadow);
  }
  /* A lit top edge: a sheet picks up the light along its first centimetre, and
     without it the glass reads as a flat tint. */
  .boot-in::before {
    content: ''; position: absolute; inset: 0; border-radius: inherit;
    background: linear-gradient(180deg, var(--boot-sheen) 0%, transparent 26%);
    pointer-events: none;
  }
  /* One slow band of light crosses the card, so the surface is never still
     even while the bar is waiting. Transform only, and behind the content.

     It is created by html.boot-lit, one frame after the card has painted,
     rather than with the markup: a full-card gradient inside an animated
     pseudo-element is rastered into a layer of its own, and on a cold renderer
     that layer lands after the card it crosses. The band is transparent for
     the first 3.5 s of its 6.5 s cycle, so a frame of delay costs the
     animation nothing and saves the first frame a second full-card gradient. */
  .boot-in::after { content: none; }
  html.boot-lit .boot-in::after {
    content: ""; position: absolute; inset: -40% -10%;
    background: linear-gradient(104deg, transparent 38%,
      var(--glint) 50%, transparent 62%);
    transform: translateX(-70%) rotate(0.001deg);
    animation: bootSweep 6.5s ease-in-out infinite;
    pointer-events: none;
  }
  @keyframes bootSweep {
    0%, 55% { transform: translateX(-70%); opacity: 0; }
    70%     { opacity: .9; }
    100%    { transform: translateX(70%); opacity: 0; }
  }
  .boot-in > * { position: relative; z-index: 1; }

  /* The mark: the mascot inside a lit well, with a green-to-gold ring drawn
     round it. The ring is a masked conic ring rather than a border, so it can
     carry the two colours and a white highlight in one stroke; it turns very
     slowly, which is the only motion on the card that is not the bar. */
  .boot-mark {
    position: relative; flex: none; isolation: isolate;
    width: 168px; height: 168px; border-radius: 50%;
    display: grid; place-items: center;
    background: var(--boot-well);
    box-shadow: var(--boot-well-shadow);
  }
  /* The mascot itself, not a redrawn copy of it: the same cut-out the header
     and the launcher show, standing in the well. The picture brings its own
     transparent background, so it needs no disc and no border. The shadow is
     a drop-shadow for the same reason: it follows the silhouette instead of
     the box the PNG is drawn in. */
  .boot-fox-bob {
    position: relative; z-index: 1; display: grid; place-items: center;
    transform-origin: 50% 62%;
  }
  /* The bob is on the wrapper and the shadow on the picture: a filter on an
     animated element is re-rasterised every frame (see the backdrop's own
     note), and this shadow is a per-pixel blur of a 132px cut-out. */
  .boot-fox {
    width: 132px; height: 132px; display: block;
    /* The picture comes from the stylesheet, not from the markup: the image
       carries no src, so the first frame a child sees is already the child's
       own mascot. A src in the markup was the adults' fox, and the swap to
       this one waited for body.kids, which the app adds after the boot has
       painted - one frame of the wrong animal. */
    content: url("brand/kids-fox.webp");
    filter: drop-shadow(0 10px 16px rgba(74, 58, 30, .22));
  }

  /* Every line in the brand block is centred on the card's axis: the
     wordmark, the English line and the Persian one under it. The Persian line
     is its own rtl run, so it needs the alignment said out loud as well as the
     direction - rtl on its own puts it against the right edge, which is what
     made the two lines look like two separate columns. */
  .boot-brand { display: grid; justify-items: center; gap: 4px; text-align: center; }
  .boot-name {
    font-size: 46px; font-weight: 800; letter-spacing: -1.8px;
    line-height: var(--line-spacing);
    /* The wordmark is a gradient clipped to the letters. It has to be built
       from inks, not from fills: a fill is chosen to sit behind text, so in
       the dark theme a fill-based gradient was a near-black run with the
       letters cut out of it - a title made of background. The greens and
       golds are declared in both blocks above. */
    background: linear-gradient(96deg, var(--boot-name-a) 0%,
      var(--boot-name-b) 40%, var(--boot-name-c) 64%, var(--boot-name-d) 96%);
    -webkit-background-clip: text; background-clip: text;
    -webkit-text-fill-color: transparent; color: transparent;
  }
  /* One thing the app actually does, said while the day is being read. */
  .boot-wait { width: 100%; display: grid; gap: 9px; }
  /* ---- the adults' loading page -----------------------------------------
     A title page with a turning leaf. The field is a night sky of four soft
     lights with a faint geometric weave and drifting dust; one sheet of glass
     sits on it, carrying the wordmark set wide, one sentence, an open book,
     and the count in its foot.

     The book is the reason this screen exists. A loader that only reports
     time reads as a queue; one that shows a page being turned reads as a
     product. The first spread is markup, so the first frame is complete, and
     the leaf is turned by the module, which swaps the pages behind it.

     Nothing can clip and nothing is cut: the overlay is the screen, the card
     is a capped column inside it, the page scrolls when it is short, and a
     phone gets a smaller book, not a broken one. */
  .boot-adult { display: none; }

  html:not([data-band="kids"]) .boot { padding: 0; }

  html:not([data-band="kids"]) .boot-in {
    width: 100%; max-width: none; height: 100%; margin: 0;
    padding: 0; border: 0; border-radius: 0;
    display: flex; flex-direction: column;
    background: none; box-shadow: none; overflow: hidden;
    backdrop-filter: none; -webkit-backdrop-filter: none;
  }
  html:not([data-band="kids"]) .boot-in > *:not(.boot-adult) { display: none; }
  /* Adults get one field layer only. The legacy card rules above still
     paint .boot-in::before (a full-screen sheen) and, once boot-lit lands,
     ::after (a full-screen animated sweep) behind .boot-adult; on phone
     WebViews those layers clipped the screen and showed as a wrong
     second background. Suppress both paint layers for the adult band.
     The shadow rule is already neutralised by the reset above. */
  html:not([data-band="kids"]) .boot-in::before,
  html:not([data-band="kids"]) .boot-in::after { content: none; }
  /* The .boot backdrop wash is the kids' field now; for adults it painted
     a second gradient behind .boot-adult's own --grad-page field. */
  html:not([data-band="kids"]) .boot {
    background-color: transparent; background-image: none;
  }

  /* the field covers the screen, so the overlay is the page itself. Light
     uses the app page gradient so the first frame and the opened app share
     one background; dark keeps the night sky below. */
  html:not([data-band="kids"]) .boot-adult {
    position: relative; isolation: isolate; display: block;
    width: 100%; height: 100%; min-height: 0;
    overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain;
    color: var(--bm-ink);
    background-color: var(--bm-sky);
  }
  html:not([data-theme="dark"]):not([data-band="kids"]) .boot-adult { background-image: var(--grad-page); }
  html[data-theme="dark"]:not([data-band="kids"]) .boot-adult {
    background-color: #0B0D12;
    background-image:
      radial-gradient(80% 60% at 50% 0%, rgba(130, 150, 190, .12), transparent 62%),
      linear-gradient(170deg, #0E1219 0%, #0B0D12 52%, #080A0E 100%);
  }
  html[data-theme="dark"]:not([data-band="kids"]) .bm-orb,
  html[data-theme="dark"]:not([data-band="kids"]) .bm-grain { display: none; }
  html[data-theme="dark"]:not([data-band="kids"]) .bm-glass {
    background: linear-gradient(158deg, #1B202B 0%, #131720 100%);
    background-image: linear-gradient(158deg, #1B202B 0%, #131720 100%);
    border-color: rgba(255, 255, 255, 0.07);
    box-shadow: none;
  }

  /* ---- the field ------------------------------------------------------- */
  .bm-stage { position: absolute; inset: 0; z-index: 0; overflow: hidden; pointer-events: none; }
  /* Four still lights. They used to drift, but a 70px blur re-rasterises on
     every frame it moves, and the book already carries the motion. */
  /* The four lights keep their soft radial falloff and lose the 64px blur
     filter: a screen-size blur is re-rasterised on every frame it moves. */
  .bm-orb { position: absolute; display: block; border-radius: 50%; opacity: .75; }
  .bm-o1 { width: 46vmax; height: 46vmax; left: -12vmax; top: -14vmax; background: radial-gradient(circle, var(--bm-orb-1), transparent 65%); }
  .bm-o2 { width: 40vmax; height: 40vmax; right: -12vmax; bottom: -16vmax; background: radial-gradient(circle, var(--bm-orb-2), transparent 65%); }
  .bm-o3 { width: 26vmax; height: 26vmax; left: 55%; top: -8vmax; background: radial-gradient(circle, var(--bm-orb-3), transparent 65%); opacity: .45; }
  .bm-o4 { width: 18vmax; height: 18vmax; left: 8%; bottom: 4%; background: radial-gradient(circle, var(--bm-orb-4), transparent 65%); opacity: .5; }
  /* a weave of thin cells, faded out at the edges so the field has a middle */
  .bm-geo {
    position: absolute; inset: 0; width: 100%; height: 100%; opacity: .6;
    -webkit-mask-image: radial-gradient(ellipse at center, var(--mask) 15%, transparent 70%);
    mask-image: radial-gradient(ellipse at center, var(--mask) 15%, transparent 70%);
  }
  .bm-geo path { fill: none; stroke: var(--bm-geo-line); stroke-width: 1; }
  .bm-sky { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .bm-grain {
    position: absolute; inset: 0; opacity: .07; mix-blend-mode: overlay;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
  }
  .bm-trail {
    position: absolute; height: 1px; width: 240px; opacity: 0;
    background: linear-gradient(90deg, transparent, var(--bm-trail), transparent);
    transform: rotate(-28deg);
    animation: bmTrail 9s linear infinite;
  }
  .bm-tr1 { left: 8%; top: 78%; }
  .bm-tr2 { left: 40%; top: 92%; animation-delay: -4s; }
  .bm-tr3 { left: 70%; top: 85%; animation-delay: -7s; }
  @keyframes bmTrail {
    0%   { opacity: 0; transform: translate(0, 0) rotate(-28deg); }
    8%   { opacity: .8; }
    30%  { opacity: 0; transform: translate(420px, -230px) rotate(-28deg); }
    100% { opacity: 0; }
  }

  /* ---- the card -------------------------------------------------------- */
  .bm-scene {
    position: relative; z-index: 2; min-height: 100%;
    display: flex; align-items: center; justify-content: center;
    padding: max(16px, env(safe-area-inset-top)) 12px
             max(16px, env(safe-area-inset-bottom));
  }
  .bm-glass {
    position: relative; z-index: 5;
    width: min(700px, 96vw);
    padding: clamp(18px, 3.2vh, 34px) clamp(14px, 3vw, 44px) clamp(18px, 3vh, 30px);
    border-radius: 36px;
    display: flex; flex-direction: column; align-items: center;
    background-color: var(--bm-glass);
    background-image: linear-gradient(145deg, var(--bm-glass-2), transparent 46%);
    border: 1px solid var(--bm-glass-line);
    box-shadow: 0 50px 120px -30px var(--bm-glass-shadow),
                0 0 0 1px var(--bm-gold-line-strong),
                inset 0 1px 0 var(--bm-glass-edge);
    /* No backdrop blur. It samples the whole field under the card on every
       frame the card moves, and on this phone that was the lag: the glass
       keeps its translucent fill, so it still reads as glass. */
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    transform-style: preserve-3d;
    animation: bmHover 9s ease-in-out infinite;
  }
  .bm-glass::before {
    content: ""; position: absolute; inset: 10px; border-radius: 28px;
    border: 1px solid var(--bm-glass-inner); pointer-events: none;
  }
  /* the lit top edge: without it the glass reads as a flat tint */
  .bm-glass::after {
    content: ""; position: absolute; left: 8%; right: 8%; top: 0; height: 1px;
    background: linear-gradient(90deg, transparent, var(--bm-gold-line-strong),
      var(--bm-gold-bright), var(--bm-gold-line-strong), transparent);
    opacity: .8;
  }
  @keyframes bmHover { 50% { transform: translateY(-8px) rotateX(1.2deg); } }

  .bm-brand {
    font-family: ui-serif, Georgia, "Times New Roman", serif;
    font-weight: 600; font-size: clamp(27px, 5.4vw, 40px); line-height: var(--line-spacing);
    letter-spacing: .34em; text-indent: .34em; text-transform: uppercase;
    text-align: center;
    background: linear-gradient(180deg, var(--bm-brand-a) 26%,
      var(--bm-brand-b) 68%, var(--bm-brand-c));
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  .bm-tag {
    margin: 10px 0 0; text-align: center; text-wrap: balance;
    font-size: clamp(12px, 1.6vw, 15px); font-weight: 300; letter-spacing: .08em;
    color: var(--bm-tag);
  }
  .bm-div {
    display: block; width: 120px; height: 1px; margin-top: 14px;
    background: linear-gradient(90deg, transparent, var(--bm-gold-line-strong), transparent);
  }

  /* ---- the book --------------------------------------------------------
     A cover, two stacks of pages, two spread surfaces, one leaf that turns,
     a shadow on the floor and a cast shadow on the page it uncovers. The
     aspect ratio is the one a paperback open at the middle has. */
  .bm-bookwrap {
    perspective: 2000px; margin: clamp(8px, 2.2vh, 22px) 0 clamp(20px, 3.4vh, 34px);
    width: 100%; display: flex; justify-content: center;
  }
  .bm-book {
    position: relative; width: min(560px, 100%); aspect-ratio: 1.62;
    transform: rotateX(18deg); transform-style: preserve-3d;
  }
  .bm-shadow {
    position: absolute; left: 3%; right: 3%; bottom: -7%; height: 12%;
    background: radial-gradient(ellipse, var(--bm-book-shadow), transparent 70%);
    filter: blur(8px); transform: translateZ(-40px);
  }
  .bm-cover {
    position: absolute; inset: -3% -2.5% -4%; border-radius: 10px 10px 14px 14px;
    background: var(--bm-cover);
    border: 1px solid var(--bm-cover-line);
    box-shadow: inset 0 0 30px var(--bm-cover-shade);
    transform: translateZ(-14px);
  }
  .bm-stack {
    position: absolute; top: 1%; bottom: -1.2%; width: 49.4%;
    background: var(--bm-stack); border-radius: 3px; transform: translateZ(-6px);
  }
  .bm-sl { left: .6%; }
  .bm-sr { right: .6%; }
  .bm-pg {
    position: absolute; top: 0; bottom: 0; width: 50%;
    background-color: var(--bm-paper); color: var(--bm-deep);
    overflow: hidden; padding: 7% 6.5%;
    display: flex; flex-direction: column; justify-content: center;
    background-image: radial-gradient(var(--bm-dot) 1px, transparent 1.2px);
    background-size: 5px 5px;
  }
  .bm-pl { left: 0; border-radius: 6px 0 0 6px; }
  .bm-pr { right: 0; border-radius: 0 6px 6px 0; }
  /* the gutter: the paper darkens where it falls into the fold */
  .bm-pg::after {
    content: ""; position: absolute; top: 0; bottom: 0; width: 18%; pointer-events: none;
  }
  .bm-pl::after { right: 0; background: linear-gradient(90deg, transparent, var(--bm-gutter)); }
  .bm-pr::after { left: 0; background: linear-gradient(270deg, transparent, var(--bm-gutter)); }
  .bm-leaf {
    visibility: hidden; position: absolute; right: 0; top: 0; bottom: 0; width: 50%;
    transform-origin: left center; transform-style: preserve-3d; z-index: 4;
    will-change: transform;
  }
  .bm-face {
    position: absolute; inset: 0;
    backface-visibility: hidden; -webkit-backface-visibility: hidden;
    background-color: var(--bm-paper); color: var(--bm-deep);
    padding: 7% 6.5%; display: flex; flex-direction: column; justify-content: center;
    overflow: hidden;
    background-image: radial-gradient(var(--bm-dot) 1px, transparent 1.2px);
    background-size: 5px 5px;
  }
  .bm-face.bm-f { border-radius: 0 6px 6px 0; }
  .bm-face.bm-b { transform: rotateY(180deg); border-radius: 6px 0 0 6px; }
  .bm-sh { position: absolute; inset: 0; pointer-events: none; opacity: 0; }
  .bm-face.bm-f .bm-sh { background: linear-gradient(90deg, transparent, var(--bm-leaf-shade)); }
  .bm-face.bm-b .bm-sh { background: linear-gradient(270deg, transparent, var(--bm-leaf-shade)); }
  .bm-cast {
    position: absolute; top: 2%; bottom: -2%; left: 50%; width: 50%; z-index: 3;
    background: linear-gradient(90deg, var(--bm-cast), transparent);
    opacity: 0; filter: blur(10px); transform-origin: left; pointer-events: none;
  }
  .bm-spine {
    position: absolute; left: 49.4%; width: 1.2%; top: 0; bottom: 0; z-index: 6;
    background: var(--bm-spine); transform: translateZ(1px);
  }

  /* ---- what is written on the paper ------------------------------------ */
  .bm-k {
    font-size: clamp(7px, 1.2vw, 10.5px); letter-spacing: .28em;
    text-transform: uppercase; font-weight: 600; color: var(--bm-label);
  }
  .bm-wd {
    font-family: ui-serif, Georgia, "Times New Roman", serif;
    font-size: clamp(18px, 4.2vw, 38px); line-height: var(--line-spacing); font-weight: 600;
    margin: .22em 0; color: var(--bm-deep);
  }
  .bm-pw {
    font-family: ui-serif, Georgia, "Times New Roman", serif;
    font-size: clamp(15px, 3.4vw, 28px); line-height: var(--line-spacing); font-weight: 600;
    margin: .1em 0 .2em; color: var(--bm-deep);
  }
  .bm-ph { font-size: clamp(8px, 1.5vw, 12.5px); letter-spacing: .04em; color: var(--bm-phon); }
  .bm-rule { display: block; height: 1px; width: 60%; margin: .65em 0; background: linear-gradient(90deg, var(--bm-page-rule), transparent); }
  .bm-d { font-size: clamp(8px, 1.35vw, 11.5px); line-height: var(--line-spacing); color: var(--bm-soft); }
  .bm-q {
    font-family: ui-serif, Georgia, "Times New Roman", serif; font-style: italic;
    font-size: clamp(12px, 2.4vw, 21px); line-height: var(--line-spacing); color: var(--bm-quote);
  }
  .bm-g {
    font-family: ui-serif, Georgia, "Times New Roman", serif;
    font-size: clamp(11px, 2vw, 17px); line-height: var(--line-spacing); margin-top: .4em;
    color: var(--bm-quote);
  }
  .bm-g b { color: var(--bm-accent); font-weight: 600; border-bottom: 1px solid var(--bm-page-rule); }
  .bm-pn {
    position: absolute; bottom: 4%; font-size: 8px; letter-spacing: .2em;
    color: var(--bm-pn);
  }
  .bm-pl .bm-pn { left: 6.5%; }
  .bm-pr .bm-pn { right: 6.5%; }

  /* ---- the count ------------------------------------------------------- */
  .bm-prog { width: min(560px, 100%); display: flex; flex-direction: column; gap: 11px; margin-top: clamp(14px, 2.6vh, 26px); }
  .bm-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
  .bm-status { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
  .bm-msg {
    font-size: 13px; font-weight: 300; letter-spacing: .06em; color: var(--bm-msg);
    min-height: 1.2em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  /* From Uiverse.io by alexruix - https://uiverse.io/alexruix/fluffy-starfish-52
     MIT License, Copyright (c) alexruix (Alex Ruiz)
     The nine-cell ripple, set at nine pixels a cell beside the status line:
     the same wave, the same delays, in the bar's own green-to-gold. */
  .bm-ripple {
    --bm-cell: 9px; --bm-gap: 1px; --bm-cells: 3;
    --bm-total: calc(var(--bm-cells) * (var(--bm-cell) + 2 * var(--bm-gap)));
    flex: none; display: flex; flex-wrap: wrap;
    width: var(--bm-total); height: var(--bm-total);
  }
  .bm-ripple .bm-cell {
    flex: 0 0 var(--bm-cell); margin: var(--bm-gap);
    background-color: transparent; box-sizing: border-box; border-radius: 2px;
    animation: 1.5s bmRipple ease infinite;
  }
  .bm-ripple .d-1 { animation-delay: 100ms; }
  .bm-ripple .d-2 { animation-delay: 200ms; }
  .bm-ripple .d-3 { animation-delay: 300ms; }
  .bm-ripple .d-4 { animation-delay: 400ms; }
  .bm-cell:nth-child(1) { --bm-cell-color: var(--bm-fill-a); }
  .bm-cell:nth-child(2) { --bm-cell-color: color-mix(in srgb, var(--bm-fill-a) 72%, var(--bm-fill-b)); }
  .bm-cell:nth-child(3) { --bm-cell-color: color-mix(in srgb, var(--bm-fill-a) 44%, var(--bm-fill-b)); }
  .bm-cell:nth-child(4) { --bm-cell-color: color-mix(in srgb, var(--bm-fill-a) 28%, var(--bm-fill-b) 72%); }
  .bm-cell:nth-child(5) { --bm-cell-color: var(--bm-fill-b); }
  .bm-cell:nth-child(6) { --bm-cell-color: color-mix(in srgb, var(--bm-fill-b) 55%, var(--bm-fill-c) 65%); }
  .bm-cell:nth-child(7) { --bm-cell-color: color-mix(in srgb, var(--bm-fill-b) 30%, var(--bm-fill-c)); }
  .bm-cell:nth-child(8) { --bm-cell-color: color-mix(in srgb, var(--bm-fill-b) 14%, var(--bm-fill-c)); }
  .bm-cell:nth-child(9) { --bm-cell-color: var(--bm-fill-c); }
  @keyframes bmRipple {
    0% { background-color: transparent; }
    30% { background-color: var(--bm-cell-color); }
    60% { background-color: transparent; }
    100% { background-color: transparent; }
  }
  /* The count is a small instrument dial, not a badge: a raised cream face
     with a hairline rim and a top light, the number set in the app's own
     face at a fixed width, so 7, 42 and 100 take the same room and the dial
     never shifts as the number climbs. */
  .bm-count {
    flex: none; display: inline-flex; align-items: baseline; gap: 2px;
    min-width: 64px; justify-content: center;
    padding: 5px 12px 7px; border-radius: 999px;
    background: var(--bm-count-bg); border: 1px solid var(--bm-count-line);
    box-shadow: inset 0 1px 0 var(--bm-count-edge), 0 4px 10px -4px var(--bm-glass-shadow);
    font-family: var(--font-body);
    font-size: 15px; font-weight: 600; letter-spacing: .01em;
    color: var(--bm-count);
  }
  #bootpctadult { font-variant-numeric: tabular-nums; min-width: 3ch; text-align: right; }
  #bootpctadult.tick { animation: bootTick .18s ease-out; }
  .bm-count sup { font-size: 9px; font-weight: 600; letter-spacing: .08em; color: var(--bm-label); }
  .bm-foot .progress-track,
  .bm-prog .progress-track {
    position: relative; height: 5px; border-radius: 5px;
    background: var(--bm-track); overflow: hidden;
    box-shadow: inset 0 1px 2px var(--bm-track-shade);
  }
  #bootfilladult {
    position: absolute; inset: 0; border-radius: 5px;
    transform-origin: 0 50%; transform: scaleX(0);
    background: linear-gradient(90deg, var(--bm-fill-a), var(--bm-fill-b) 48%, var(--bm-fill-c));
    box-shadow: 0 0 16px var(--bm-fill-glow);
  }
  /* a sheen crosses the filled part, so a bar waiting on a slow read still
     looks alive; it is clipped to the bar, so it can never paint past it */
  #bootfilladult::after {
    content: ""; position: absolute; inset: 0;
    background: linear-gradient(100deg, transparent 30%, var(--bm-sheen) 50%, transparent 70%);
    background-size: 200% 100%;
    animation: bmSheen 2.2s linear infinite;
  }
  @keyframes bmSheen {
    from { background-position: 200% 0; }
    to   { background-position: -100% 0; }
  }
  .boot-bead {
    position: absolute; top: 50%; left: 0; z-index: 1;
    width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 50%;
    pointer-events: none; background: var(--bm-fill-c);
    box-shadow: 0 0 10px var(--bm-fill-glow);
  }

  /* ---- the things around the card --------------------------------------
     On a wide screen the card is a table with objects on it: a letter tile, a
     sound, a word card, a pattern and a globe. They are decoration and they
     are hidden from the reader; a phone gets none of them, because at that
     width they would sit on the card. */
  .bm-fl { position: absolute; z-index: 3; margin: 0; animation: bmBob 8s ease-in-out infinite; }
  @keyframes bmBob { 50% { transform: translateY(-16px) rotate(2deg); } }
  .bm-tile {
    border-radius: 22px; padding: 0;
    display: flex; align-items: center; justify-content: center;
    background-color: var(--bm-tile);
    border: 1px solid var(--bm-tile-line);
    box-shadow: 0 24px 50px -14px var(--bm-glass-shadow), inset 0 1px 0 var(--bm-tile-edge);
    backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  }
  .bm-aa {
    width: 96px; height: 96px; left: calc(50% - 500px); top: 17%;
    font-family: ui-serif, Georgia, "Times New Roman", serif;
    font-weight: 600; font-size: 52px; color: var(--bm-tile-ink);
  }
  .bm-aa i {
    font-style: normal;
    background: linear-gradient(180deg, var(--bm-tile-ink), var(--bm-tile-gold));
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  .bm-sch {
    width: 84px; height: 84px; border-radius: 50%;
    font-family: ui-serif, Georgia, "Times New Roman", serif;
    font-size: 40px; color: var(--bm-tile-blue);
    right: calc(50% - 480px); top: 13%; animation-delay: -2s;
  }
  .bm-wc {
    width: 148px; padding: 14px 16px; flex-direction: column;
    align-items: flex-start; gap: 3px; border-radius: 20px;
    right: calc(50% - 540px); bottom: 16%; animation-delay: -4s;
    transform: rotate(6deg);
  }
  .bm-wc small { font-size: 9px; letter-spacing: .25em; text-transform: uppercase; color: var(--bm-tile-gold); }
  .bm-wc b {
    font-family: ui-serif, Georgia, "Times New Roman", serif;
    font-size: 23px; font-weight: 600; color: var(--bm-tile-ink);
  }
  .bm-wc span { font-size: 11px; color: var(--bm-tile-gold); }
  .bm-gram {
    left: calc(50% - 560px); bottom: 12%; padding: 12px 18px; border-radius: 16px;
    font-family: ui-serif, Georgia, "Times New Roman", serif; font-style: italic;
    font-size: 17px; color: var(--bm-tile-ink); animation-delay: -6s;
  }
  .bm-gram em { font-style: normal; color: var(--bm-tile-gold); }
  .bm-hp {
    right: calc(50% - 470px); top: 50%; width: 84px; animation-delay: -1s;
    filter: drop-shadow(0 14px 18px var(--bm-glass-shadow));
  }
  .bm-globe {
    left: calc(50% - 470px); top: 46%; width: 92px; height: 92px; border-radius: 50%;
    overflow: hidden; animation-delay: -3s; background: radial-gradient(circle at 32% 28%,
      var(--bm-globe-a), var(--bm-globe-b) 38%, var(--bm-globe-c) 70%, var(--bm-globe-c));
    box-shadow: 0 0 50px var(--bm-globe-glow);
  }
  .bm-globe svg { width: 200%; height: 100%; animation: bmSpinFlat 14s linear infinite; }
  .bm-globe svg .bm-land { fill: var(--bm-globe-land); }
  .bm-globe svg .bm-mesh { fill: none; stroke: var(--bm-globe-line); stroke-width: .7; }
  @keyframes bmSpinFlat { to { transform: translateX(-50%); } }
  .bm-globe::after {
    content: ""; position: absolute; inset: 0; border-radius: 50%;
    background: radial-gradient(circle at 30% 25%, var(--bm-tile-edge), transparent 35%);
  }

  /* ---- the sizes -------------------------------------------------------
     A shorter phone gets a smaller card, and a narrow one a smaller book:
     every part stays, only the type and the padding come down. */
  @media (max-width: 1100px) { .bm-fl { display: none; } }
  @media (max-width: 700px) {
    .bm-aa, .bm-sch, .bm-hp, .bm-gram { display: none; }
    .bm-glass { border-radius: 26px; }
    .bm-book { transform: rotateX(10deg); }
  }
  @media (max-height: 700px) {
    .bm-fl { display: none; }
    .bm-glass { padding: 16px 14px 14px; border-radius: 24px; }
    .bm-tag { margin-top: 6px; font-size: 12px; }
    .bm-div { margin-top: 9px; }
    .bm-bookwrap { margin: 8px 0 18px; }
    .bm-msg { font-size: 11.5px; }
    .bm-row { gap: 6px; }
  }
  /* A short or landscape phone has no room for a book at full size.
     No zoom property here: phone WebViews apply it late or not at all, which left
     the card at full size and clipped. Standard shrinking instead:
     narrower glass, less padding, a smaller book, no hover lift. */
  @media (max-height: 600px) {
    .bm-glass { width: min(560px, 96vw); padding: 14px 14px 12px; animation: none; }
    .bm-bookwrap { margin: 6px 0 12px; }
    .bm-book { width: min(420px, 100%); }
    .bm-brand { font-size: 26px; }
    .bm-prog { margin-top: 10px; }
  }
  @media (max-height: 470px) {
    .bm-glass { width: min(480px, 96vw); padding: 10px 12px 10px; }
    .bm-book { width: min(320px, 100%); }
    .bm-brand { font-size: 22px; }
    .bm-tag { display: none; }
    .bm-div { margin-top: 8px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .bm-glass, .bm-fl, #bootfilladult::after, .bm-trail, .bm-globe svg, .bm-ripple .bm-cell { animation: none; }
    #bootpctadult.tick { animation: none; }
  }

  /* ---- the child's loading page ---------------------------------------
     The adult boot is a plate with one sentence and one meter. A child gets
     no sentence at all: what is left is a cream sticker with
     the mascot on a sun blob, three hopping letters and a rainbow bar - one
     picture, no prose, legible to someone who cannot read either language.
     The band is set in the document head from the stored account, so this is
     painted on the first frame; nothing here waits for the app to boot. */
  .boot-kid { display: none; }
  html[data-band="kids"] .boot {
    background:
      radial-gradient(60% 40% at 8% 0%, rgba(255, 138, 61, .30), transparent 70%),
      radial-gradient(55% 36% at 96% 6%, rgba(52, 120, 246, .22), transparent 72%),
      radial-gradient(62% 42% at 50% 106%, rgba(237, 106, 168, .26), transparent 72%),
      linear-gradient(160deg, var(--k-bg) 0%, var(--k-surface) 55%, var(--k-surface-2) 100%);
    padding: max(20px, env(safe-area-inset-top)) 18px
             max(20px, env(safe-area-inset-bottom));
  }
  html[data-band="kids"] .boot-in {
    width: min(100%, 420px); gap: 10px;
    padding: 34px 26px 22px; border-radius: 38px;
    border: 3px solid var(--k-boot-edge);
    background-color: var(--k-surface);
    background-image: linear-gradient(170deg, var(--k-surface) 0%, var(--k-surface-2) 100%);
    backdrop-filter: none; -webkit-backdrop-filter: none;
    box-shadow: 0 10px 0 var(--k-boot-foot),
      0 34px 60px -26px rgba(120, 70, 20, .50),
      0 0 0 12px rgba(255, 255, 255, .40),
      0 0 74px rgba(255, 176, 64, .28);
    /* it arrives with a bounce instead of a fade: the first thing a child sees
       should feel like it landed, not like it loaded */
    animation: bkCardIn .9s cubic-bezier(.2, 1.5, .4, 1) both;
  }
  @keyframes bkCardIn {
    0% { opacity: 0; transform: scale(.78) translateY(14px); }
    62% { opacity: 1; transform: scale(1.035) translateY(0); }
    100% { opacity: 1; transform: scale(1); }
  }
  /* the card's own glint is replaced by a slow warm pulse behind everything */
  html[data-band="kids"] .boot-in::after {
    display: block; content: ''; position: absolute; inset: -30%; z-index: 0;
    background: radial-gradient(circle at 50% 24%, rgba(255, 190, 80, .30), transparent 62%);
    animation: bkGlow 4.2s ease-in-out infinite; pointer-events: none;
  }
  html[data-band="kids"] .boot-mark {
    position: relative; isolation: isolate;
    width: 156px; height: 156px; border-radius: 46% 54% 52% 48% / 50% 46% 54% 50%;
    background: radial-gradient(circle at 34% 26%, var(--k-c8-w), var(--k-c8) 74%);
    box-shadow: 0 7px 0 var(--k-boot-sun), inset 0 -8px 0 rgba(255, 255, 255, .32),
      0 0 46px rgba(255, 196, 80, .55);
    animation: bkBob 2.4s ease-in-out infinite;
  }
  /* the sun's rays, a ring of soft wedges turning behind the mascot */
  html[data-band="kids"] .boot-mark::before {
    content: ''; position: absolute; inset: -46%; z-index: -1; border-radius: 50%;
    background: repeating-conic-gradient(from 0deg,
      rgba(255, 176, 60, .34) 0deg 6deg, transparent 6deg 21deg);
    -webkit-mask: radial-gradient(circle, transparent 46%, rgba(0, 0, 0, 1) 48%, rgba(0, 0, 0, 1) 60%, transparent 62%);
    mask: radial-gradient(circle, transparent 46%, rgba(0, 0, 0, 1) 48%, rgba(0, 0, 0, 1) 60%, transparent 62%);
    animation: bkSpin 26s linear infinite;
  }
  /* and a breathing glow under it, so the card is never a still picture */
  html[data-band="kids"] .boot-mark::after {
    content: ''; position: absolute; inset: -30%; z-index: -2; border-radius: 50%;
    background: radial-gradient(circle, rgba(255, 190, 80, .60), rgba(255, 190, 80, 0) 68%);
    animation: bkGlow 2.8s ease-in-out infinite;
  }
  html[data-band="kids"] .boot-fox { width: 146px; height: 146px; }
  html[data-band="kids"] .boot-name { font-size: 34px; letter-spacing: -.4px; }
  .boot-burst { position: absolute; inset: 0; pointer-events: none; z-index: -1; }
  .boot-burst i {
    position: absolute; left: 50%; top: 50%; width: 9px; height: 9px; border-radius: 50%;
    background: var(--k-c1); box-shadow: 0 0 10px rgba(255, 255, 255, .9);
    transform: translate(-50%, -50%) rotate(var(--a)) translateY(-40px) scale(.2);
    opacity: 0;
    animation: bkBurst 2.9s cubic-bezier(.2, .7, .3, 1) infinite;
    animation-delay: var(--d, 0s);
  }
  .boot-burst i:nth-child(2) { background: var(--k-c8); }
  .boot-burst i:nth-child(3) { background: var(--k-c3); }
  .boot-burst i:nth-child(4) { background: var(--k-c6); }
  .boot-burst i:nth-child(5) { background: var(--k-c5); }
  .boot-burst i:nth-child(6) { background: var(--k-c7); }
  .boot-burst i:nth-child(7) { background: var(--k-c2); }
  .boot-burst i:nth-child(8) { background: var(--k-c4); }
  html[data-band="kids"] .loader { display: none; }
  html[data-band="kids"] .boot-wait { gap: 12px; }
  html[data-band="kids"] .boot-loading { gap: 0; }
  html[data-band="kids"] .boot-track {
    height: 18px; border-radius: 999px; background: var(--k-boot-track);
    box-shadow: inset 0 2px 0 rgba(120, 70, 20, .08), 0 0 18px rgba(255, 176, 64, .28);
  }
  html[data-band="kids"] .boot-track i {
    position: relative;
    background: linear-gradient(90deg, var(--k-c1) 0%, var(--k-c8) 34%,
      var(--k-c7) 62%, var(--k-c6) 100%);
    border-radius: 999px;
    box-shadow: 0 0 16px rgba(255, 176, 64, .55);
  }
  html[data-band="kids"] .boot-track i::before {
    content: ''; position: absolute; right: -4px; top: 50%; width: 22px; height: 22px;
    transform: translateY(-50%); border-radius: 50%;
    background: radial-gradient(circle, var(--k-c8) 0%, rgba(255, 205, 95, .85) 40%, rgba(255, 200, 90, 0) 74%);
    box-shadow: 0 0 22px rgba(255, 180, 60, .95);
    animation: bkGlow 1.7s ease-in-out infinite;
  }
  html[data-band="kids"] .boot-kid {
    position: relative; display: flex; align-items: flex-end; justify-content: center;
    width: 100%; height: 78px;
  }
  .boot-kid .bk-letters { display: flex; gap: 10px; align-items: flex-end; }
  .boot-kid .bk-letters i {
    width: 58px; height: 58px; display: grid; place-items: center;
    border-radius: 18px; font-style: normal; font-size: 32px; font-weight: 800;
    color: var(--k-on-primary);
    box-shadow: 0 6px 0 rgba(90, 45, 10, .24), 0 0 26px rgba(255, 255, 255, .70),
      inset 0 -5px 0 rgba(0, 0, 0, .10);
    animation: bkHop 1.35s cubic-bezier(.4, 1.5, .5, 1) infinite;
  }
  .boot-kid .bk-letters i:nth-child(1) { background: var(--k-c1); }
  .boot-kid .bk-letters i:nth-child(2) { background: var(--k-c3); animation-delay: .16s; }
  .boot-kid .bk-letters i:nth-child(3) { background: var(--k-c6); animation-delay: .32s; }
  .boot-kid .bk-fly { position: absolute; font-size: 20px; opacity: .95;
    animation: bkFloat 5.2s ease-in-out infinite; }
  .boot-kid .bk-a { left: 3%; top: 6px; animation-delay: -1s; }
  .boot-kid .bk-b { right: 5%; top: 0; animation-delay: -2.4s; }
  .boot-kid .bk-c { left: 15%; bottom: 2px; font-size: 18px; animation-delay: -3.3s; }
  .boot-kid .bk-d { right: 16%; bottom: 0; font-size: 17px; animation-delay: -.6s; }
  @keyframes bkHop {
    0%, 100% { transform: translateY(0) scale(1, 1); }
    35% { transform: translateY(-13px) scale(.96, 1.04); }
    60% { transform: translateY(0) scale(1.04, .96); }
  }
  @keyframes bkBurst {
    0% { opacity: 0; transform: translate(-50%, -50%) rotate(var(--a)) translateY(-42px) scale(.2); }
    18% { opacity: 1; }
    62% { opacity: 0; transform: translate(-50%, -50%) rotate(var(--a)) translateY(-104px) scale(1.15); }
    100% { opacity: 0; transform: translate(-50%, -50%) rotate(var(--a)) translateY(-104px) scale(.2); }
  }
  @keyframes bkSpin { to { transform: rotate(1turn); } }
  @keyframes bkGlow {
    0%, 100% { opacity: .55; }
    50% { opacity: 1; }
  }
  @keyframes bkFloat {
    0%, 100% { transform: translateY(0) rotate(-7deg); }
    50% { transform: translateY(-9px) rotate(9deg); }
  }
  @keyframes bkBob {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-6px); }
  }
  @media (prefers-reduced-motion: reduce) {
    html[data-band="kids"] .boot-in,
    html[data-band="kids"] .boot-mark,
    html[data-band="kids"] .boot-in::after,
    html[data-band="kids"] .boot-mark::before,
    html[data-band="kids"] .boot-mark::after,
    html[data-band="kids"] .boot-track i::before,
    .boot-burst i,
    .boot-kid .bk-letters i,
    .boot-kid .bk-fly { animation: none; }
  }

  .boot-loading {
    width: 100%; display: flex; align-items: center; gap: 12px;
  }
  /* the counter changes softly, without a bounce: the class is re-applied
     only when the whole number changes, so the number stays calm while the
     bar does the moving */
  @keyframes bootTick {
    0% { opacity: .55; }
    100% { opacity: 1; }
  }

  /* ---- the exit ---------------------------------------------------------
     A plain cross-fade: the loading sheet dissolves in place while the app
     underneath fades in at the same time. Nothing moves up, scales or is
     clipped - the hand-off from boot to app is one calm, smooth transition. */
  html:not([data-band="kids"]) .boot.gone {
    opacity: 1; visibility: visible; pointer-events: none;
    animation: bootFade .45s ease both;
  }
  @keyframes bootFade {
    from { opacity: 1; }
    to   { opacity: 0; }
  }
  .app.boot-settle { animation: bootSettle .5s ease both; }
  @keyframes bootSettle {
    from { opacity: 0; }
    to   { opacity: 1; }
  }

  /* The bar counts sections that have actually landed, so it has to be a
     real width rather than an animation on a fixed timeline. Transform
     only, so filling it costs no layout on a phone. */
  .boot-track {
    position: relative; flex: 1 1 auto;
    height: 15px; border-radius: 999px;
    background: var(--boot-track-bg); overflow: hidden;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.55),
      inset 0 0 0 1px var(--boot-track-line);
  }
  /* A stripe moving inside the filled part, so a bar that is waiting on a slow
     read still looks alive. Kept to the bar's own painted width. */
  .boot-track i::after {
    content: ""; position: absolute; inset: 0;
    background: repeating-linear-gradient(115deg,
      var(--glint-soft) 0 6px, transparent 6px 14px);
    animation: bootStripe 1.1s linear infinite;
  }
  @keyframes bootStripe {
    from { transform: translateX(-14px); }
    to   { transform: translateX(0); }
  }
  /* No transition here: the bar is repainted from the one eased ratio every
     frame (see Boot), and a transition on top of that would put the bar and
     the percentage back on two different clocks. */
  .boot-track i {
    position: relative;
    display: block; width: 100%; height: 100%; border-radius: inherit;
    background: var(--boot-fill);
    box-shadow: 0 0 14px var(--boot-fill-glow);
    transform: scaleX(0); transform-origin: 0 50%;
  }
  /* A phone shorter than the design gets the same card, drawn a size down,
     rather than a card whose foot is cut off. */
  @media (max-height: 720px) {
    .boot-in { gap: 12px; padding: 28px 20px 18px; }
    .boot-mark { width: 138px; height: 138px; }
    .boot-fox { width: 106px; height: 106px; }
    .boot-name { font-size: 38px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .boot { transition: none; }
    .boot-in { animation: none; }
    .boot-in::after { animation: none; opacity: 0; }
    .boot-track i::after { animation: none; }
    .boot-fox-bob { animation: none; }
    .boot-track i { transition: none; }
    /* reduced motion still gets out, but by the shortest route: no fade,
       no rise, no zoom - the sheet is just gone */
    html:not([data-band="kids"]) .boot.gone { animation: none; opacity: 0; visibility: hidden; }
    .app.boot-settle { animation: none; }
  }

`;

export const BOOT_MARKUP = `<div class="boot" id="boot" role="status" aria-live="polite"
     aria-label="Loading Fluentify / در حال بارگذاری">
    <div class="boot-in">
      <!-- The adults' loading page: one scene. A field of four soft lights and
           drifting dust, one sheet of glass carrying the wordmark and a
           sentence, an open book whose right leaf turns every four seconds,
           and the count in the card's foot. Every coloured part is markup and
           every colour is a token, so the first frame is complete in both
           themes and nothing here waits for a picture. -->
      <div class="boot-adult">
        <div class="bm-stage" aria-hidden="true">
          <i class="bm-orb bm-o1"></i>
          <i class="bm-orb bm-o2"></i>
          <i class="bm-orb bm-o3"></i>
          <i class="bm-orb bm-o4"></i>
          <svg class="bm-geo" width="100%" height="100%">
            <defs>
              <pattern id="bmGeo" width="90" height="156" patternUnits="userSpaceOnUse">
                <path d="M45 0l45 26v52l-45 26-45-26V26zM45 104v52M0 78L-45 104M90 78l45 26" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#bmGeo)" />
          </svg>
          <canvas class="bm-sky"></canvas>
          <div class="bm-grain"></div>
          <div class="bm-trail bm-tr1"></div>
          <div class="bm-trail bm-tr2"></div>
          <div class="bm-trail bm-tr3"></div>
        </div>
        <div class="bm-scene">
          <div class="bm-fl bm-tile bm-aa" aria-hidden="true"><i>Aa</i></div>
          <div class="bm-fl bm-tile bm-sch" aria-hidden="true">&#601;</div>
          <div class="bm-fl bm-tile bm-wc" aria-hidden="true">
            <small>New word</small><b>resilient</b><span>able to recover quickly</span>
          </div>
          <div class="bm-fl bm-tile bm-gram" aria-hidden="true">had <em>+</em> past participle</div>
          <div class="bm-fl bm-globe" aria-hidden="true">
            <svg viewBox="0 0 200 100" preserveAspectRatio="none">
              <g class="bm-mesh">
                <path d="M0 25h200M0 50h200M0 75h200" />
                <path d="M0 0v100M25 0v100M50 0v100M75 0v100M100 0v100M125 0v100M150 0v100M175 0v100M200 0v100" />
              </g>
              <g class="bm-land">
                <path d="M18 22q14-8 26 2t4 22q-10 8-18 2t-12-26zM60 52q12-4 18 8t-6 24q-10-6-12-32zM120 20q16-8 30 2t8 18q-14 6-24 0t-14-20zM140 52q14-2 24 8t-4 20q-14 0-20-12t0-16zM96 30q6-4 10 2t-4 10q-6-2-6-12z" />
              </g>
            </svg>
          </div>
          <svg class="bm-fl bm-hp" viewBox="0 0 100 100" aria-hidden="true">
            <defs>
              <linearGradient id="bmHg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="var(--bm-tile-ink)" />
                <stop offset="1" stop-color="var(--bm-tile-gold)" />
              </linearGradient>
            </defs>
            <path d="M16 62V50a34 34 0 0168 0v12" fill="none" stroke="url(#bmHg)" stroke-width="6" stroke-linecap="round" />
            <rect x="8" y="56" width="20" height="32" rx="9" fill="none" stroke="url(#bmHg)" stroke-width="3" />
            <rect x="72" y="56" width="20" height="32" rx="9" fill="none" stroke="url(#bmHg)" stroke-width="3" />
          </svg>

          <div class="bm-glass">
            <div class="bm-brand">Fluentify</div>
            <p class="bm-tag">Master the language. Shape your future.</p>
            <span class="bm-div" aria-hidden="true"></span>

            <div class="bm-bookwrap">
              <div class="bm-book">
                <div class="bm-shadow" aria-hidden="true"></div>
                <div class="bm-cover" aria-hidden="true"></div>
                <div class="bm-stack bm-sl" aria-hidden="true"></div>
                <div class="bm-stack bm-sr" aria-hidden="true"></div>
                <div class="bm-pg bm-pl" id="bmPageL">
                  <div class="bm-k">Expression</div>
                  <div class="bm-wd">break the ice</div>
                  <div class="bm-ph">idiom</div>
                  <span class="bm-rule"></span>
                  <div class="bm-d">to start a conversation with strangers</div>
                  <div class="bm-d">He told a joke to break the ice.</div>
                  <div class="bm-pn">01</div>
                </div>
                <div class="bm-pg bm-pr" id="bmPageR">
                  <div class="bm-k">Vocabulary</div>
                  <div class="bm-wd">eloquent</div>
                  <div class="bm-ph">/ˈɛləkwənt/ · adjective · C1</div>
                  <span class="bm-rule"></span>
                  <div class="bm-d">expressing yourself readily, clearly, effectively</div>
                  <div class="bm-d">Her letter was short and eloquent.</div>
                  <div class="bm-pn">02</div>
                </div>
                <div class="bm-cast" id="bmCast" aria-hidden="true"></div>
                <div class="bm-leaf" id="bmLeaf" aria-hidden="true">
                  <div class="bm-face bm-f" id="bmFaceF"><span class="bm-sh"></span></div>
                  <div class="bm-face bm-b" id="bmFaceB"><span class="bm-sh"></span></div>
                </div>
                <span class="bm-spine" aria-hidden="true"></span>
              </div>
            </div>

            <div class="bm-prog">
              <div class="bm-row">
                <span class="bm-status">
                  <!-- From Uiverse.io by alexruix - https://uiverse.io/alexruix/fluffy-starfish-52
                       MIT License, Copyright (c) alexruix (Alex Ruiz) -->
                  <span class="bm-ripple" aria-hidden="true">
                    <span class="bm-cell d-0"></span><span class="bm-cell d-1"></span><span class="bm-cell d-2"></span>
                    <span class="bm-cell d-1"></span><span class="bm-cell d-2"></span>
                    <span class="bm-cell d-2"></span><span class="bm-cell d-3"></span>
                    <span class="bm-cell d-3"></span><span class="bm-cell d-4"></span>
                  </span>
                  <span class="bm-msg" id="bmMsg">Opening your book…</span>
                </span>
                <span class="bm-count" role="status" aria-label="Loading percentage"><b id="bootpctadult">0</b><sup>%</sup></span>
              </div>
              <div class="progress-track" role="progressbar" aria-label="Application loading"
                   aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                <div id="bootfilladult"></div>
                <span class="boot-bead" aria-hidden="true"></span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="boot-mark" aria-hidden="true">
        <!-- the burst: eight sparks thrown outward from the mascot, each its
             own hue, staggered so the ring never fires all at once. It is the
             child's band that gives them colours; on the adult card the ring
             and the wordmark are the only colour. -->
        <span class="boot-burst"><i style="--a:0deg;--d:0s"></i><i style="--a:45deg;--d:.35s"></i><i style="--a:90deg;--d:.7s"></i><i style="--a:135deg;--d:1.05s"></i><i style="--a:180deg;--d:1.4s"></i><i style="--a:225deg;--d:1.75s"></i><i style="--a:270deg;--d:2.1s"></i><i style="--a:315deg;--d:2.45s"></i></span>
        <span class="boot-fox-bob">
          <!-- No src here: the picture for this band is named in the
               stylesheet, so a child's device never asks for the adults' fox
               and cannot paint it for a single frame. -->
          <img class="boot-fox" alt="" width="132"
               height="132" fetchpriority="high" decoding="sync">
        </span>
      </div>
      <div class="boot-brand">
        <div class="boot-name">Fluentify</div>
      </div>
      <div class="boot-wait">
        <div class="boot-loading" aria-hidden="true">
          <div class="boot-track"><i id="bootfill"></i></div>
        </div>
      </div>
      <!-- The child's loading page: a sticker, a mascot, three bouncing
           letters and a rainbow bar. No sentence anywhere - the words on the
           adult version (tagline, three tiles, rotating facts, footer) are
           hidden by CSS when the account is a child's. -->
      <div class="boot-kid" aria-hidden="true">
        <span class="bk-fly bk-a">✏️</span>
        <span class="bk-fly bk-b">🌟</span>
        <span class="bk-fly bk-c">🎈</span>
        <span class="bk-fly bk-d">📚</span>
        <span class="bk-letters"><i>A</i><i>B</i><i>C</i></span>
      </div>
    </div>
  </div>
`;
