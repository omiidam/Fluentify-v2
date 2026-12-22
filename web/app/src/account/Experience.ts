/* Which room the account opens into: the adult page or the child's.
 *
 * The page's `const Experience`, ported whole. It reads the band from the
 * account, derives it from the age when the account predates the question,
 * paints the body classes the shell uses, and holds the once-only age gate.
 * Kids and the gate arrive through ports.
 */
import type { Band, ExperienceApi, ExperiencePorts } from './types';

export function createExperience(ports: ExperiencePorts): ExperienceApi {
  const ACCOUNT = 'fluentify.auth.account';
  const KIDS_UNDER = 15;
  const AGE_MIN = 0, AGE_MAX = 120;

  const $ = (id: any) => document.getElementById(id);
  const read = (k: any, d: any) => {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }
    catch (e: any) { return d; }
  };
  const write = (k: any, v: any) => {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e: any) { /* private */ }
  };

  /* A whole number of years, or null. The field is a number input, but a
     number input still submits "", "9.5" and "-3", and none of those is an
     age. */
  function cleanAge(value: any) {
    const text = String(value == null ? '' : value).trim();
    if (!/^\d{1,3}$/.test(text)) return null;
    const age = Number(text);
    return age >= AGE_MIN && age <= AGE_MAX ? age : null;
  }

  const bandFor = (age: any) => (age == null ? '' : age < KIDS_UNDER ? 'kids' : 'adults');

  /* The band saved on the account. An account made before this existed has
     no age yet, and answers nothing until the gate adds one. */
  function current() {
    const account = read(ACCOUNT, null);
    if (!account) return '';
    /* The band belongs to a signed-in account: after sign-out the store still
       holds the record, but the app in front of the learner is the sign-in
       card, and that is never drawn in a child's palette. */
    if (!ports.auth().signedIn()) return '';
    if (account.band === 'kids' || account.band === 'adults') return account.band;
    return bandFor(cleanAge(account.age));
  }

  const kids = () => current() === 'kids';

  /* Kids are not one audience. An eight-year-old and a thirteen-year-old read
     at different speeds and want different pictures, so the presentation has
     three registers - younger, middle, older - chosen from the same age the
     band already uses. This is presentation only: it never touches the level
     the learner is working at. */
  const TIER_YOUNG_UNDER = 8, TIER_OLDER_FROM = 12;
  function tierOf(age: any) {
    const years = cleanAge(age);
    if (years == null) return 'mid';
    if (years < TIER_YOUNG_UNDER) return 'young';
    return years < TIER_OLDER_FROM ? 'mid' : 'older';
  }
  function currentTier() {
    const account = read(ACCOUNT, null);
    if (!account || !kids()) return '';
    /* an account the gate has not reached yet is shown the middle register */
    return tierOf(account.age);
  }
  const adults = () => current() === 'adults';
  const missing = () => {
    const account = read(ACCOUNT, null);
    return !!account && cleanAge(account.age) == null;
  };

  /* Adds the age to the account that is already here. It never writes a new
     record: the name, the email, the hash and everything the learner has done
     stay exactly where they were. */
  function saveAge(age: any) {
    const account = read(ACCOUNT, null);
    if (!account || age == null) return '';
    account.age = age;
    account.band = bandFor(age);
    write(ACCOUNT, account);
    return account.band;
  }

  function paint() {
    const band = current();
    document.body.classList.toggle('kids', band === 'kids');
    document.documentElement.setAttribute('data-experience', band || 'none');
    const tier = band === 'kids' ? currentTier() : '';
    ['kids-young', 'kids-mid', 'kids-older'].forEach((c) => {
      document.body.classList.toggle(c, !!tier && c === 'kids-' + tier);
    });
    if (band === 'kids') { ports.kids()?.enable(); ports.kids()?.repaint(); }
    else ports.kids()?.off();
    document.dispatchEvent(new CustomEvent('fluentify:experience', {detail: {band}}));
    return band;
  }

  /* ---- the gate for accounts that predate the question ----------------- */
  function ageError(pair: any) {
    const box = $('ageerr');
    if (!box) return;
    box.innerHTML = pair
      ? `<div>${pair[0]}</div><div dir="rtl" lang="fa">${pair[1]}</div>` : '';
  }

  function askAge() {
    const box = $('agegate');
    if (!box) return false;
    /* Same hold as the sign-in gate: never over the loading screen. */
    if (document.body.dataset.boot !== 'done') {
      const run = () => { if (!box.hidden) return; askAge(); };
      const fire = () => { document.removeEventListener('fluentify:boot-done', fire); run(); };
      document.addEventListener('fluentify:boot-done', fire);
      setTimeout(fire, 9000);
      return true;
    }
    box.hidden = false;
    ageError(null);
    const input = $('ageinput');
    if (input) {
      (input as HTMLInputElement).value = '';
      setTimeout(() => input.focus({preventScroll: true}), 60);
    }
    return true;
  }

  function submitAge() {
    const field = document.getElementById('ageinput') as HTMLInputElement | null;
    const age = cleanAge(field ? field.value : '');
    if (age == null) {
      ageError(['Type your age as a whole number from 0 to 120.',
                'سن را به‌صورت عددی درست بین ۰ تا ۱۲۰ بنویس.']);
      return '';
    }
    const band = saveAge(age);
    const box = $('agegate');
    if (box) box.hidden = true;
    paint();
    if (document.getElementById('acbody')) ports.auth().paintAccount();
    land(band);
    return band;
  }

  /* The adult bundle is loaded on demand when a child switches to the adult
     room. The page starts with only the account bundle for a child, so the
     adult sections mount here, once, without reloading the document. */
  let adultsLoading: Promise<void> | null = null;
  function ensureAdults(): Promise<void> {
    const w = window as unknown as { Home?: { open?: () => void } };
    if (w.Home) return Promise.resolve();
    if (adultsLoading) return adultsLoading;
    adultsLoading = new Promise<void>((resolve) => {
      const ref = document.querySelector('script[src*="main-mid.js"]') as HTMLScriptElement | null;
      const src = ref && ref.src ? ref.src : '';
      const q = src.indexOf('?') >= 0 ? src.slice(src.indexOf('?')) : '';
      const tag = document.createElement('script');
      tag.src = 'app/adults.js' + q;
      tag.async = true;
      tag.dataset.adultsBundle = '1';
      tag.onload = () => resolve();
      tag.onerror = () => resolve();
      document.head.appendChild(tag);
    });
    return adultsLoading;
  }

  /* The room changed inside the same document. No reload and no cover: the
     sections already loaded stay loaded, and the new room opens on its own
     home. */
  function land(band: Band) {
    if (band === 'kids') { ports.kids()?.land(); return; }
    if (band !== 'adults') return;
    const go = () => {
      if (current() !== 'adults') return;
      try {
        const w = window as unknown as { Home?: { open?: () => void } };
        if (w.Home && w.Home.open) w.Home.open();
      } catch (e: any) { /* Home is still mounting */ }
    };
    const w = window as unknown as { Home?: { open?: () => void } };
    if (w.Home) go();
    else ensureAdults().then(go);
  }

  function restart() {
    const band = current();
    if (band) land(band);
  }

  /* The band, after sign-up. Kids and Adults are two rooms over one account -
     the same words, the same level, the same progress - so switching moves
     nobody's work: it writes one field, repaints the shell, and the other room
     opens on what it always opens on. Nothing is copied and nothing is reset,
     which is also why the switch can be pressed twice without consequence. */
  function setBand(next: any) {
    const account = read(ACCOUNT, null);
    if (!account) return '';
    const band = next === 'kids' ? 'kids' : 'adults';
    if (current() === band) return band;
    account.band = band;
    write(ACCOUNT, account);
    paint();
    land(band);
    return band;
  }

  /* Called once, after the session gate has let the learner in. An adult with
     an age goes straight to the page they always had; a child gets the kids
     layer; an account without an age is asked once, here, before anything
     else. */
  function sync() {
    const account = read(ACCOUNT, null);
    if (!account || !ports.auth().signedIn()) { paint(); return ''; }
    if (cleanAge(account.age) == null) { return askAge() ? 'ask' : ''; }
    const band = paint();
    if (band === 'kids') ports.kids()?.land();
    return band;
  }

  function onSignedIn() {
    const wasKids = document.body.classList.contains('kids');
    ports.kids()?.off();
    const band = sync();
    if (band && (band === 'kids') !== wasKids) land(band === 'ask' ? '' : band);
  }

  return {cleanAge, bandFor, current, kids, adults, missing, saveAge, setBand, paint, restart,
          sync, askAge, submitAge, onSignedIn, tier: currentTier, tierOf,
          kidsUnder: () => KIDS_UNDER, min: AGE_MIN, max: AGE_MAX,
          tiers: {young: TIER_YOUNG_UNDER, older: TIER_OLDER_FROM}};
}
