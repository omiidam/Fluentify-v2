/* ---- the boot screen ----
 * The first thing a learner sees is the fox walking in, and adults hold the
 * screen for three seconds so the turning page is seen (children keep the
 * shorter 1.2s hold). Sections are counted behind it so the screen never
 * claims to be ready before it is.
 *
 * It always comes down. Four ways out, and the point of listing them is that
 * any one of them failing still leaves the app usable. A loader that cannot
 * be dismissed is worse than no loader: it is a blank screen with an
 * animation on it, and there is no way to tell that from a crash.
 *
 *   1. the walk finishing and the sections landing, both
 *   2. an uncaught error, which otherwise leaves the overlay over a page that
 *      is mostly working and so looks broken
 *   3. a rejected promise, which would otherwise be silent
 *   4. a deadline, for the case where a fetch simply never settles
 *
 * Authored in TypeScript and built to web/boot/boot.js, which both the web
 * page and the offline build inline as it is shipped. Python used to hold this
 * module as a string inside the page template; a string is not a language
 * anything can check, so the loader - the one screen that must never fail on
 * the way in - had no compile step, no types, and no way to catch a typo
 * before a learner's first frame. The build is tools/build_boot.py.
 */

declare const ChatFox: { mount(): void };
declare function composerFocus(): void;

interface BootApi {
  /** Kept for callers that want to explain the wait. */
  say(): void;
  /** A section landed: `done` of `total` have their data. */
  step(done: number, total: number): void;
  /** Every section is in; the floor and the bar still decide the exit. */
  ready(): void;
  /** Take the card down now. Idempotent. */
  hide(): void;
}

const Boot: BootApi = (() => {
  const noop: BootApi = { say() {}, step() {}, ready() {}, hide() {} };
  const el = document.getElementById('boot');
  if (!el) return noop;

  /* The card's sweep and drop shadow wait for html.boot-lit, so the first
     raster carries the card and the fox instead of a second full-card gradient
     on top of them. Two frames, not one: a single requestAnimationFrame
     callback runs before that frame is painted, which would put the sweep back
     into the frame this keeps it out of. */
  const frame = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame : (fn: FrameRequestCallback) => setTimeout(fn, 16);
  frame(() => frame(() => document.documentElement.classList.add('boot-lit')));

  /* The card is the app's opening screen and it runs for three seconds for
     adults (children keep the shorter 1.2s hold) so the turning page is seen,
     and the bar is synced to those three seconds: 0% at the
     first frame, 100% at three seconds when the reads finished earlier. The
     reads behind it usually finish first; if one does not, the screen stays
     until the bar actually reaches 100%, which is what makes the number
     honest, and the ceiling below still bounds the wait. An error or a
     rejection no longer takes it down at once: on a phone the first seconds
     carry stray errors, and a loader that vanishes early reads as a flicker,
     so a failure arms the exit and the card still leaves at three seconds. */
  const FLOOR_MS = document.documentElement.dataset.band === 'kids' ? 1200 : 3000;     // adults hold three seconds so the page turn is seen
  /* The bar's zero is the frame this card is first painted on, not the
     navigation start. A phone starts the WebView, then parses a 2.5 MB page,
     so navigation happens seconds before this module runs: a clock tied to
     navigationStart was already spent by the time the card appeared, and the
     card showed 0% and then vanished at once. Three seconds now means
     three seconds the learner can actually see. */
  const CLOCK0 = performance.now();
  /* Milliseconds left on a span that began at CLOCK0, never negative. */
  const spanLeft = (span: number): number =>
    Math.max(0, span - (performance.now() - CLOCK0));

  const CEILING_MS = 8000;   // past this the user is watching a spinner, not a load

  /* The adults' bar, the bead that rides its filled end and the number. The
     child's card keeps its own plain bar, which is the only part of the old
     card's row that is still drawn; both are painted from the one ratio. */
  const fill = document.getElementById('bootfill') as HTMLElement | null;
  const adultFill = document.getElementById('bootfilladult') as HTMLElement | null;
  const adultPct = document.getElementById('bootpctadult') as HTMLElement | null;
  const adultMsg = document.getElementById('bmMsg') as HTMLElement | null;
  const bead = document.querySelector('.boot-bead') as HTMLElement | null;
  const progressbar = document.querySelector('.progress-track') as HTMLElement | null;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  /* ?boot=hold keeps the card up for a visual check of the loading page; the
     bar still fills from the real sections, so the screenshot is the page as
     it is, only held on screen. Nothing else reads the parameter. */
  const holdStill = /[?&]boot=hold\b/.test((window.location || {}).search || '');
  let gone = false;
  let floorUp = false;
  let dataIn = false;
  let deadline = 0;

  /* One number, two readouts.
     The bar and the label were already painted from the same ratio, but not
     on the same clock: the bar eased to it over a .5s CSS transition while the
     label was set at once, so the percentage ran ahead of the bar that was
     reporting it - worst at the end, where the label read 100% while the bar
     still had a tenth of itself to fill. The ratio is eased here instead, once
     per frame, and both readouts are painted from that single value, so they
     cannot disagree: 0 is an empty bar and 0%, 1 is a full bar and 100%, and
     every frame between is the same number in both places. */
  let target = 0;      // what the sections that have landed have earned
  let shown = 0;       // what the screen is showing
  /* The bar never runs ahead of the clock: the share of the three seconds that
     has passed caps what the sections may show. Reads that land early fill
     nothing extra - the bar reaches 100% at three seconds, never sooner - and
     reads that land late are the cap, so a slow section still holds the bar
     short of full rather than the clock inventing progress. */
  const timeShare = (now: number): number =>
    Math.max(0, Math.min(1, (now - CLOCK0) / FLOOR_MS));
  const effective = (now: number): number => Math.min(target, timeShare(now));
  let timer = 0;       // the tick that closes the gap between the two
  let last = 0;        // when that tick last ran, for the time-based ease

  let lastPct = -1;

  function paint(): void {
    if (document.hidden) return;   // nothing on screen to paint on a hidden page
    const scale = 'scaleX(' + shown + ')';
    if (fill) fill.style.transform = scale;
    if (adultFill) adultFill.style.transform = scale;
    /* the bead sits on the filled end: one percentage of the track, so it is
       the same number as the bar it rides and the label under it */
    if (bead) bead.style.left = (shown * 100) + '%';
    if (progressbar) progressbar.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
    if (!adultPct) return;
    const n = Math.round(shown * 100);
    if (n === lastPct) return;
    lastPct = n;
    /* the counter lands, it does not slide: the class is re-applied only when
       the whole number changes, so the overshoot fires once per percent
       instead of once per frame */
    adultPct.textContent = String(n);
    /* The tick class went with its forced style read: `void offsetWidth` on
       every whole percent forced a synchronous layout, which is what made the
       bar stutter on a phone for a flash nobody needed. */
    /* The line beside the number keeps step with it: one quiet sentence per
       stretch of the three seconds, set from the same number the bar shows,
       so the words can never run ahead of the bar or stop at one sentence
       while the number still climbs. */
    if (adultMsg) {
      const line = n < 25 ? 'Opening your book…'
        : n < 50 ? 'Gathering your words…'
        : n < 75 ? 'Setting the page…'
        : n < 100 ? 'Almost there…'
        : 'Your learning space is ready';
      if (adultMsg.textContent !== line) adultMsg.textContent = line;
    }
  }

  /* Timed, not frame-based. A rAF loop stops dead whenever the page is hidden —
     and this overlay covers the very moment a phone is still locked or the tab
     is still in the background — so a frame-counter would leave the bar parked
     at whatever it had reached and never arrive. Elapsed time is used instead,
     with a 90ms half-life, so a tick that arrives late (a throttled timer, a
     janky frame) closes the same share of the gap a smooth one would. */
  function tick(): void {
    timer = 0;
    if (gone) return;
    const now = performance.now();
    const dt = last ? Math.min(400, now - last) : 16;
    last = now;
    const goal = effective(now);
    const gap = goal - shown;
    if (Math.abs(gap) < 0.0006) {          // close enough to land exactly on it
      shown = goal;
      paint();
      maybe();                   // 100% is one of the ways the screen comes down
      /* Landed on the sections, but the three seconds have not passed: keep the
         tick alive so the bar keeps counting to 100% on the clock. */
      if (goal < target) timer = setTimeout(tick, 16);
      return;
    }
    if (calm.matches) shown = goal;        // no glide: the number itself moves
    else shown += gap * (1 - Math.pow(0.5, dt / 90));
    paint();
    timer = setTimeout(tick, 16);
  }

  function aim(next: number): void {
    const want = Number.isFinite(next) ? next : 0;
    /* never goes backwards, never past full: a caller that reports more
       sections than it announced still cannot paint 107% */
    target = Math.max(target, Math.min(1, Math.max(0, want)));
    if (gone) return;                               // nothing left to paint on
    if (calm.matches) { shown = effective(performance.now()); paint(); maybe(); }
    if (!timer && shown !== target) { last = 0; timer = setTimeout(tick, 0); }
  }


  /* ---- the adults' book -------------------------------------------------
     The page turns its leaf every few seconds, the way a reader would: the
     right page lifts from the spine, shows its back, and lands as the new
     left page while the next spread waits on the right. The first spread is
     already in the markup, so a page that never runs this shows one whole
     book rather than two blank pages - and every lookup below is allowed to
     miss, which is what keeps the child's card and the build's stub away
     from it.
  */
  const spreads: { l: string; r: string }[] = [
    {
      l: '<div class="bm-k">Expression</div><div class="bm-wd">break the ice</div>' +
         '<div class="bm-ph">idiom</div><span class="bm-rule"></span>' +
         '<div class="bm-d">to start a conversation with strangers</div>' +
         '<div class="bm-d">He told a joke to break the ice.</div>' +
         '<div class="bm-pn">01</div>',
      r: '<div class="bm-k">Vocabulary</div><div class="bm-wd">eloquent</div>' +
         '<div class="bm-ph">/ˈɛləkwənt/ · adjective · C1</div><span class="bm-rule"></span>' +
         '<div class="bm-d">expressing yourself readily, clearly, effectively</div>' +
         '<div class="bm-d">Her letter was short and eloquent.</div>' +
         '<div class="bm-pn">02</div>',
    },
    {
      l: '<div class="bm-k">Vocabulary</div><div class="bm-wd">resilient</div>' +
         '<div class="bm-ph">adjective · C1</div><span class="bm-rule"></span>' +
         '<div class="bm-d">Children are often more resilient than adults.</div>' +
         '<div class="bm-pn">03</div>',
      r: '<div class="bm-k">Grammar · Conditionals</div>' +
         '<div class="bm-g">If I <b>had known</b>, I <b>would have called</b> you.</div>' +
         '<span class="bm-rule"></span>' +
         '<div class="bm-d">Third: If + had + V3, would have + V3</div>' +
         '<div class="bm-pn">04</div>',
    },
    {
      l: '<div class="bm-k">Story</div><div class="bm-pw">The Princess and the Pea</div>' +
         '<span class="bm-rule"></span>' +
         '<div class="bm-d">A prince wants a real princess. One rainy night, a girl knocks at the gate.</div>' +
         '<div class="bm-pn">05</div>',
      r: '<div class="bm-k">Story · The Princess in the Storm</div>' +
         '<div class="bm-q">A prince wanted to marry a real princess.</div>' +
         '<span class="bm-rule"></span>' +
         '<div class="bm-d">One night, a storm came to the castle.</div>' +
         '<div class="bm-pn">06</div>',
    },
    {
      l: '<div class="bm-k">Grammar · Present perfect continuous</div>' +
         '<div class="bm-g">Subject + have / has + been + <b>V-ing</b></div>' +
         '<span class="bm-rule"></span>' +
         '<div class="bm-d">She has been working since morning.</div>' +
         '<div class="bm-pn">07</div>',
      r: '<div class="bm-k">Expression</div><div class="bm-wd">a blessing in disguise</div>' +
         '<div class="bm-ph">idiom</div><span class="bm-rule"></span>' +
         '<div class="bm-d">a bad event that turns out good</div>' +
         '<div class="bm-d">Losing that job was a blessing in disguise.</div>' +
         '<div class="bm-pn">08</div>',
    },
  ];

  function turnPages(): void {
    const left = document.getElementById('bmPageL');
    const right = document.getElementById('bmPageR');
    const leafEl = document.getElementById('bmLeaf');
    const front = document.getElementById('bmFaceF');
    const back = document.getElementById('bmFaceB');
    const cast = document.getElementById('bmCast');
    if (!left || !right || !leafEl || !front || !back || !cast) return;
    if (calm.matches) return;
    let at = 0;
    const shade = '<span class="bm-sh"></span>';
    const ease = (t: number): number =>
      t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const turn = (): void => {
      if (!el.parentNode) return;                    // the screen is gone
      const next = (at + 1) % spreads.length;
      front.innerHTML = spreads[at].r + shade;
      back.innerHTML = spreads[next].l + shade;
      right.innerHTML = spreads[next].r;
      leafEl.style.visibility = 'visible';
      const shades = leafEl.querySelectorAll('.bm-sh');
      const started = performance.now();
      const step = (now: number): void => {
        const t = Math.min(1, (now - started) / 1500);
        const e = ease(t);
        const a = -180 * e;
        const bend = Math.sin(e * Math.PI);
        leafEl.style.transform = 'translateZ(' + (bend * 26) + 'px) rotateY(' +
          a + 'deg) skewY(' + (bend * -1.6) + 'deg)';
        shades.forEach((n) => { (n as HTMLElement).style.opacity = String(bend * .9); });
        cast.style.opacity = String(bend * .8);
        const c = Math.cos(a * Math.PI / 180);
        if (a < -90) {
          cast.style.left = '0';
          cast.style.transformOrigin = 'right';
          cast.style.transform = 'scaleX(' + (-c) + ')';
        } else {
          cast.style.left = '50%';
          cast.style.transformOrigin = 'left';
          cast.style.transform = 'scaleX(' + c + ')';
        }
        if (t < 1) { requestAnimationFrame(step); return; }
        left.innerHTML = spreads[next].l;
        leafEl.style.visibility = 'hidden';
        leafEl.style.transform = '';
        cast.style.opacity = '0';
        at = next;
      };
      requestAnimationFrame(step);
    };
    setTimeout(turn, 450);
    /* one timer for the page, one that stops both when the sheet is removed:
       a loader must not leave a timer that keeps turning a page nobody sees */
    const cycle = setInterval(turn, 2600);
    const watch = setInterval(() => {
      if (el.parentNode) return;
      clearInterval(cycle);
      clearInterval(watch);
    }, 2000);
  }

  /* ---- the adults' dust -------------------------------------------------
     Thirty to a hundred dots, each falling a pixel at a time, drawn on the
     field behind the card. The colours are read from the page, so the light
     field gets navy dust and the night field gets pale gold, with no colour
     written here. Nothing starts if the canvas is absent, and the loop stops
     with the overlay. */
  function driftDust(): void {
    const c = document.querySelector('.bm-sky') as HTMLCanvasElement | null;
    if (!c || !c.getContext || calm.matches) return;
    const g = c.getContext('2d');
    if (!g) return;
    const cs = getComputedStyle(c);
    const pale = cs.getPropertyValue('--bm-dust-a').trim() || 'transparent';
    const gold = cs.getPropertyValue('--bm-dust-b').trim() || 'transparent';
    interface Dot { x: number; y: number; r: number; v: number; a: number; g: boolean }
    let w = 0, h = 0, dots: Dot[] = [];
    const size = (): void => {
      if (!c.isConnected) return;
      const dpr = 1;   // a full-screen canvas at 2x was the lag on this phone
      w = c.clientWidth || 1;
      h = c.clientHeight || 1;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round((w * h) / 30000);
      dots = Array.from({ length: Math.min(60, Math.max(14, count)) }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        r: Math.random() * 1.3 + .3, v: Math.random() * .15 + .03,
        a: Math.random() * .5 + .15, g: Math.random() < .25,
      }));
    };
    size();
    window.addEventListener('resize', size);
    const draw = (): void => {
      if (!c.isConnected) return;
      if (document.hidden) { requestAnimationFrame(draw); return; }
      g.clearRect(0, 0, w, h);
      for (const d of dots) {
        d.y -= d.v;
        d.x += Math.sin(d.y / 60) * .12;
        if (d.y < -5) { d.y = h + 5; d.x = Math.random() * w; }
        g.globalAlpha = d.a;
        g.fillStyle = d.g ? gold : pale;
        g.beginPath();
        g.arc(d.x, d.y, d.r, 0, 6.284);
        g.fill();
      }
      g.globalAlpha = 1;
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }

  turnPages();
  driftDust();

  paint();   // 0% over an empty bar, before the first section lands

  function hide(): void {
    if (gone) return;
    gone = true;
    if (holdStill) return;
    clearTimeout(timer);
    timer = 0;
    clearTimeout(deadline);
    /* Adults cross-fade the sheet away while the app fades in behind it; a
       child gets the plain fade they already know. Both still leave the tree. */
    const kid = document.documentElement.dataset.band === 'kids';
    const app = document.querySelector('.app');
    if (!kid && app) {
      app.classList.add('boot-settle');
      setTimeout(() => app.classList.remove('boot-settle'), 1200);
    }
    el.classList.add('gone');
    /* bootFade in the stylesheet is a simple 0.45 s fade in place. It is not
       the removal timer below - that only takes the empty element out of the
       tree. */
    const lift = kid ? 0 : 450;
    // Removed as well as faded: left in the tree it stays a full-screen
    // element that a later focus can land on.
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, kid ? 400 : 900);
    /* `done` means the sheet has cleared the screen, which is what the page
       waits for - not the later moment the empty element leaves the tree.
       The study plan opens half a second after this, never underneath the
       boot. */
    setTimeout(() => {
      document.body.dataset.boot = 'done';
      document.dispatchEvent(new CustomEvent('fluentify:boot-done'));
    }, kid ? 300 : lift);
    /* The page is hers now: she climbs out of the composer once the boot card
       is off the screen, so the first thing seen after loading is not a
       static corner. Timed to the sheet clearing rather than to hide() being
       called: mounted at once, she and the welcome card played their entrance
       underneath a loader that was still half over the chatroom. */
    setTimeout(() => {
      try { ChatFox.mount(); } catch (e) { /* a boot without a composer */ }
      try { composerFocus(); } catch (e) { /* a boot without a text field */ }
    }, lift);
  }

  /* Three conditions now, in whichever order they arrive: the floor the design
     asks for, the sections being in, and the bar having actually arrived at
     100%. The third is what makes the number honest at the end - the bar used
     to be able to show 96% and then be whisked away under a label that had
     already said 100%, because the dismissal and the paint were on separate
     clocks. The floor is on a timer rather than on a promise so that a slow
     section cannot extend it, and the ceiling still gets the screen down if
     the data never lands (the bar then says so, by stopping short). */
  function maybe(): void { if (floorUp && dataIn && shown >= 1) hide(); }

  setTimeout(() => {
    floorUp = true;
    /* Three seconds is the card's own time. A read still landing when the clock
       reaches the floor must not hold the screen past it, and must not leave
       the bar short of 100%: the bar completes on the clock, and the last
       sections finish behind an app that is already usable. */
    if (target < 1) aim(1);
    maybe();
  }, spanLeft(FLOOR_MS));

  deadline = setTimeout(hide, spanLeft(CEILING_MS));
  /* A failure arms the exit instead of firing it: the card still runs its
     three seconds, then comes down whether the reads landed or not. Past the
     floor the wait is zero, so a late failure hides at once. */
  let failed = false;
  const onFail = (): void => {
    if (gone || failed) return;
    failed = true;
    setTimeout(hide, spanLeft(FLOOR_MS));
  };
  window.addEventListener('error', onFail);
  window.addEventListener('unhandledrejection', onFail);

  return {
    /* Kept for callers that want to explain the wait; the card itself now
       shows only the bar and its percentage. */
    say() {},
    step(done: number, total: number): void {
      /* A section list that reported nothing is a load with no steps, and an
         unknown total must not become a division by zero and a NaN bar. */
      if (!total || total <= 0) { aim(0); return; }
      aim(Math.min(1, Math.max(0, done) / total));
    },
    /* Every section is in. The overlay still holds until the floor passes. */
    ready(): void { dataIn = true; maybe(); },
    hide,
  };
})();
