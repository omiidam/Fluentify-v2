var Boot = (() => {
  const noop = { say() {}, step() {}, ready() {}, hide() {} };
  const el = document.getElementById("boot");
  if (!el)
    return noop;
  const frame = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
  frame(() => frame(() => document.documentElement.classList.add("boot-lit")));
  /* The boot screen is a designed opening (a turning page and a counting
     bar): it needs enough time on screen to read as a boot and not as a
     flash. FLOOR_MS is that minimum hold. It is a floor, not a wall: the
     screen still waits for the critical data (Boot.ready), so a slow
     network or disk can take longer than the floor, and CEILING_MS is the
     safety net for a resource that never answers. */
  const FLOOR_MS = document.documentElement.dataset.band === "kids" ? 1200 : 3000;
  const CEILING_MS = 8000;
  const CLOCK0 = performance.now();
  const spanLeft = (span) => Math.max(0, span - (performance.now() - CLOCK0));
  const fill = document.getElementById("bootfill");
  const adultFill = document.getElementById("bootfilladult");
  const adultPct = document.getElementById("bootpctadult");
  const adultMsg = document.getElementById("bmMsg");
  const bead = document.querySelector(".boot-bead");
  const progressbar = document.querySelector(".progress-track");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const holdStill = /[?&]boot=hold\b/.test((window.location || {}).search || "");
  let gone = false;
  let floorUp = false;
  let dataIn = false;
  let deadline = 0;
  let target = 0;
  let shown = 0;
  const timeShare = (now) => Math.max(0, Math.min(1, (now - CLOCK0) / FLOOR_MS));
  const effective = (now) => Math.min(target, timeShare(now));
  let timer = 0;
  let last = 0;
  let lastPct = -1;
  function paint() {
    if (document.hidden)
      return;
    const scale = "scaleX(" + shown + ")";
    if (fill)
      fill.style.transform = scale;
    if (adultFill)
      adultFill.style.transform = scale;
    if (bead)
      bead.style.left = shown * 100 + "%";
    if (progressbar)
      progressbar.setAttribute("aria-valuenow", String(Math.round(shown * 100)));
    if (!adultPct)
      return;
    const n = Math.round(shown * 100);
    if (n === lastPct)
      return;
    lastPct = n;
    adultPct.textContent = String(n);
    if (adultMsg) {
      const line = n < 25 ? "Opening your book…" : n < 50 ? "Gathering your words…" : n < 75 ? "Setting the page…" : n < 100 ? "Almost there…" : "Your learning space is ready";
      if (adultMsg.textContent !== line)
        adultMsg.textContent = line;
    }
  }
  function tick() {
    timer = 0;
    if (gone)
      return;
    const now = performance.now();
    const dt = last ? Math.min(400, now - last) : 16;
    last = now;
    const goal = effective(now);
    const gap = goal - shown;
    if (Math.abs(gap) < 0.0006) {
      shown = goal;
      paint();
      maybe();
      if (goal < target)
        timer = setTimeout(tick, 16);
      return;
    }
    if (calm.matches)
      shown = goal;
    else
      shown += gap * (1 - Math.pow(0.5, dt / 90));
    paint();
    timer = setTimeout(tick, 16);
  }
  function aim(next) {
    const want = Number.isFinite(next) ? next : 0;
    target = Math.max(target, Math.min(1, Math.max(0, want)));
    if (gone)
      return;
    if (calm.matches) {
      shown = effective(performance.now());
      paint();
      maybe();
    }
    if (!timer && shown !== target) {
      last = 0;
      timer = setTimeout(tick, 0);
    }
  }
  const spreads = [
    {
      l: '<div class="bm-k">Expression</div><div class="bm-wd">break the ice</div>' + '<div class="bm-ph">idiom</div><span class="bm-rule"></span>' + '<div class="bm-d">to start a conversation with strangers</div>' + '<div class="bm-d">He told a joke to break the ice.</div>' + '<div class="bm-pn">01</div>',
      r: '<div class="bm-k">Vocabulary</div><div class="bm-wd">eloquent</div>' + '<div class="bm-ph">/ˈɛləkwənt/ · adjective · C1</div><span class="bm-rule"></span>' + '<div class="bm-d">expressing yourself readily, clearly, effectively</div>' + '<div class="bm-d">Her letter was short and eloquent.</div>' + '<div class="bm-pn">02</div>'
    },
    {
      l: '<div class="bm-k">Vocabulary</div><div class="bm-wd">resilient</div>' + '<div class="bm-ph">adjective · C1</div><span class="bm-rule"></span>' + '<div class="bm-d">Children are often more resilient than adults.</div>' + '<div class="bm-pn">03</div>',
      r: '<div class="bm-k">Grammar · Conditionals</div>' + '<div class="bm-g">If I <b>had known</b>, I <b>would have called</b> you.</div>' + '<span class="bm-rule"></span>' + '<div class="bm-d">Third: If + had + V3, would have + V3</div>' + '<div class="bm-pn">04</div>'
    },
    {
      l: '<div class="bm-k">Story</div><div class="bm-pw">The Princess and the Pea</div>' + '<span class="bm-rule"></span>' + '<div class="bm-d">A prince wants a real princess. One rainy night, a girl knocks at the gate.</div>' + '<div class="bm-pn">05</div>',
      r: '<div class="bm-k">Story · The Princess in the Storm</div>' + '<div class="bm-q">A prince wanted to marry a real princess.</div>' + '<span class="bm-rule"></span>' + '<div class="bm-d">One night, a storm came to the castle.</div>' + '<div class="bm-pn">06</div>'
    },
    {
      l: '<div class="bm-k">Grammar · Present perfect continuous</div>' + '<div class="bm-g">Subject + have / has + been + <b>V-ing</b></div>' + '<span class="bm-rule"></span>' + '<div class="bm-d">She has been working since morning.</div>' + '<div class="bm-pn">07</div>',
      r: '<div class="bm-k">Expression</div><div class="bm-wd">a blessing in disguise</div>' + '<div class="bm-ph">idiom</div><span class="bm-rule"></span>' + '<div class="bm-d">a bad event that turns out good</div>' + '<div class="bm-d">Losing that job was a blessing in disguise.</div>' + '<div class="bm-pn">08</div>'
    }
  ];
  function turnPages() {
    const left = document.getElementById("bmPageL");
    const right = document.getElementById("bmPageR");
    const leafEl = document.getElementById("bmLeaf");
    const front = document.getElementById("bmFaceF");
    const back = document.getElementById("bmFaceB");
    const cast = document.getElementById("bmCast");
    if (!left || !right || !leafEl || !front || !back || !cast)
      return;
    if (calm.matches)
      return;
    let at = 0;
    const shade = '<span class="bm-sh"></span>';
    const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const turn = () => {
      if (!el.parentNode)
        return;
      const next = (at + 1) % spreads.length;
      front.innerHTML = spreads[at].r + shade;
      back.innerHTML = spreads[next].l + shade;
      right.innerHTML = spreads[next].r;
      leafEl.style.visibility = "visible";
      const shades = leafEl.querySelectorAll(".bm-sh");
      const started = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - started) / 1500);
        const e = ease(t);
        const a = -180 * e;
        const bend = Math.sin(e * Math.PI);
        leafEl.style.transform = "translateZ(" + bend * 26 + "px) rotateY(" + a + "deg) skewY(" + bend * -1.6 + "deg)";
        shades.forEach((n) => {
          n.style.opacity = String(bend * 0.9);
        });
        cast.style.opacity = String(bend * 0.8);
        const c = Math.cos(a * Math.PI / 180);
        if (a < -90) {
          cast.style.left = "0";
          cast.style.transformOrigin = "right";
          cast.style.transform = "scaleX(" + -c + ")";
        } else {
          cast.style.left = "50%";
          cast.style.transformOrigin = "left";
          cast.style.transform = "scaleX(" + c + ")";
        }
        if (t < 1) {
          requestAnimationFrame(step);
          return;
        }
        left.innerHTML = spreads[next].l;
        leafEl.style.visibility = "hidden";
        leafEl.style.transform = "";
        cast.style.opacity = "0";
        at = next;
      };
      requestAnimationFrame(step);
    };
    setTimeout(turn, 450);
    const cycle = setInterval(turn, 2600);
    const watch = setInterval(() => {
      if (el.parentNode)
        return;
      clearInterval(cycle);
      clearInterval(watch);
    }, 2000);
  }
  function driftDust() {
    const c = document.querySelector(".bm-sky");
    if (!c || !c.getContext || calm.matches)
      return;
    const g = c.getContext("2d");
    if (!g)
      return;
    const cs = getComputedStyle(c);
    const pale = cs.getPropertyValue("--bm-dust-a").trim() || "transparent";
    const gold = cs.getPropertyValue("--bm-dust-b").trim() || "transparent";
    let w = 0, h = 0, dots = [];
    const size = () => {
      if (!c.isConnected)
        return;
      const dpr = 1;
      w = c.clientWidth || 1;
      h = c.clientHeight || 1;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(w * h / 30000);
      dots = Array.from({ length: Math.min(60, Math.max(14, count)) }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 1.3 + 0.3,
        v: Math.random() * 0.15 + 0.03,
        a: Math.random() * 0.5 + 0.15,
        g: Math.random() < 0.25
      }));
    };
    size();
    window.addEventListener("resize", size);
    const draw = () => {
      if (!c.isConnected)
        return;
      if (document.hidden) {
        requestAnimationFrame(draw);
        return;
      }
      g.clearRect(0, 0, w, h);
      for (const d of dots) {
        d.y -= d.v;
        d.x += Math.sin(d.y / 60) * 0.12;
        if (d.y < -5) {
          d.y = h + 5;
          d.x = Math.random() * w;
        }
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
  paint();
  function hide() {
    if (gone)
      return;
    gone = true;
    if (holdStill)
      return;
    clearTimeout(timer);
    timer = 0;
    clearTimeout(deadline);
    const kid = document.documentElement.dataset.band === "kids";
    const app = document.querySelector(".app");
    if (!kid && app) {
      app.classList.add("boot-settle");
      setTimeout(() => app.classList.remove("boot-settle"), 1200);
    }
    el.classList.add("gone");
    /* bootFade in the stylesheet is a simple 0.45 s fade in place; this is
       how long the page waits before it says the boot is done. */
    const lift = kid ? 0 : 450;
    setTimeout(() => {
      if (el.parentNode)
        el.parentNode.removeChild(el);
    }, kid ? 400 : 900);
    setTimeout(() => {
      document.body.dataset.boot = "done";
      document.dispatchEvent(new CustomEvent("fluentify:boot-done"));
    }, kid ? 300 : lift);
    setTimeout(() => {
      try {
        ChatFox.mount();
      } catch (e) {}
      try {
        composerFocus();
      } catch (e) {}
    }, lift);
  }
  function maybe() {
    if (floorUp && dataIn && shown >= 1)
      hide();
  }
  setTimeout(() => {
    floorUp = true;
    if (target < 1)
      aim(1);
    maybe();
  }, spanLeft(FLOOR_MS));
  deadline = setTimeout(hide, spanLeft(CEILING_MS));
  let failed = false;
  const onFail = () => {
    if (gone || failed)
      return;
    failed = true;
    setTimeout(hide, spanLeft(FLOOR_MS));
  };
  window.addEventListener("error", onFail);
  window.addEventListener("unhandledrejection", onFail);
  return {
    say() {},
    step(done, total) {
      if (!total || total <= 0) {
        aim(0);
        return;
      }
      aim(Math.min(1, Math.max(0, done) / total));
    },
    ready() {
      dataIn = true;
      maybe();
    },
    hide
  };
})();
