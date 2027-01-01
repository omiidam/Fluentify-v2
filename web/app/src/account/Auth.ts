/* The account gate, the session and the account panel.
 *
 * This is the page's `const Auth` object, ported whole: the password rule and
 * its blocklist, the local credential (PBKDF2, 150,000 iterations, a random
 * salt), the seven-day sliding session, recovery, and the panel that reads
 * the profile and edits it. The storage keys, the record shape and every
 * message are unchanged, so a device that signed in before this moved reads
 * back the same account and the same session.
 *
 * The network client, the band switch, the kids layer and Home's plan sheet
 * arrive through the ports, lazily, because the page builds them after this
 * module and Home reads Auth on its first paint.
 */
import type { AuthApi, AuthPorts } from './types';
import { buildWeeklyPlan, weakestSkill } from './weeklyPlan';
import { buildProgressChart, renderProgressChart } from './progressChart';

export function createAuth(ports: AuthPorts): AuthApi {
  const cloud = () => ports.cloud();
  const experience = () => ports.experience();
  const kids = () => ports.kids();
  const faces = () => ports.faces();
  const study = () => ports.study();
  const anim = () => ports.anim();
  const theme = () => ports.theme();
  const panels = () => ports.panels?.();
  const ACCOUNT = 'fluentify.auth.account';
  const SESSION = 'fluentify.auth.session';
  const DAYS = 7;
  const DAY = 86400000;
  const ITER = 150000;

  let account: any = null, session: any = null, tab: any = 'signin';
  /* The loading screen lifts before the gate opens: a show() that comes
     while boot still runs is held, never shown over it. */
  let pendingShow: any = null;
  let bootDone = false;
  const bootReady = () => bootDone || document.body.dataset.boot === 'done';
  const whenBootDone = (run: any) => {
    if (bootReady()) { run(); return; }
    const fire = () => { bootDone = true; document.removeEventListener('fluentify:boot-done', fire); run(); };
    document.addEventListener('fluentify:boot-done', fire);
    setTimeout(fire, 9000);
  };
  let lastTouch = 0;

  const $ = (id: any): any => document.getElementById(id);
  /* A list of elements, typed once: the page's markup is the contract. */
  const all = (sel: string): any[] => Array.from(document.querySelectorAll(sel));
  const read = (k: any, d: any) => {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }
    catch (e: any) { return d; }
  };
  const write = (k: any, v: any) => {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e: any) { /* private */ }
  };
  const drop = (k: any) => { try { localStorage.removeItem(k); } catch (e: any) { /* private */ } };
  const esc = (s: any) => String(s == null ? '' : s)
    .replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'} as Record<string, string>)[c] || c);

  const b64 = (bytes: any) => btoa(Array.from(bytes as ArrayLike<number>)
    .map((b) => String.fromCharCode(b)).join(''));
  const unb64 = (s: any) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  const canHash = () => !!(window.crypto && crypto.subtle && crypto.getRandomValues);

  async function derive(password: any, salt: any, iterations: any) {
    const key = await crypto.subtle.importKey(
      'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      {name: 'PBKDF2', salt: unb64(salt), iterations, hash: 'SHA-256'}, key, 256);
    return b64(new Uint8Array(bits));
  }

  const newSalt = () => {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return b64(a);
  };

  /* ---- pure arithmetic, tested by tools/check_auth.py ------------------- */
  function sessionLeft(st: any, now: any) {
    return st && typeof st.seen === 'number' ? Math.max(0, st.seen + DAYS * DAY - now) : 0;
  }
  /* A server-authenticated session also has an offline boundary. The local
     sliding window keeps the app usable on a plane; once the account has not
     been confirmed by the server for the configured grace period, the app
     stops treating the device as signed in and asks for the network again. */
  function graceLeft(st: any, now: any) {
    if (!st || !st.server) return Infinity;
    const days = cloud()?.CFG?.graceDays ?? 14;
    const at = Number(st.verifiedAt) || 0;
    return at ? Math.max(0, at + days * DAY - now) : 0;
  }
  const isOpen = (st: any, now: any) => sessionLeft(st, now) > 0 && graceLeft(st, now) > 0;
  const online = () => !!cloud()?.enabled;

  /* Server error codes translated into the two-language voice of this card. */
  function cloudPair(err: any) {
    const code = (err && err.code) || 'network';
    const pairs: Record<string, string[]> = {
      network: ['سرور در دسترس نیست؛ اتصال اینترنت را بررسی کن.',
                'The server cannot be reached. Connect to the internet and try again.'],
      invalid_credentials: ['نام کاربری یا گذرواژه نادرست است.', 'Wrong username or password.'],
      account_suspended: ['این حساب معلق شده است؛ با پشتیبانی تماس بگیر.',
                          'This account is suspended. Contact support.'],
      account_disabled: ['این حساب در دسترس نیست.', 'This account is not available.'],
      account_unverified: ['پیش از ورود، ایمیلت را تأیید کن.',
                           'Verify your email before signing in.'],
      account_exists: ['این نام کاربری یا ایمیل از قبل حساب دارد.',
                       'That username or email already has an account.'],
      rate_limited: ['تلاش‌ها زیاد شد؛ چند دقیقه بعد دوباره امتحان کن.',
                     'Too many attempts. Wait a few minutes and try again.'],
      session_expired: ['نشست تمام شد؛ دوباره وارد شو.', 'Your session expired. Sign in again.'],
      invalid_token: ['این پیوند بازیابی نامعتبر یا منقضی است.', 'That reset link is invalid or expired.'],
      weak_password: ['سرور این گذرواژه را نپذیرفت؛ یکی دیگر انتخاب کن.',
                      'The server rejected that password. Choose another.'],
    };
    return pairs[code] || ['درخواست انجام نشد.',
                           String((err && err.message) || 'The request failed.')];
  }

  /* ---- the password rule ------------------------------------------------
     Four requirements, and they are requirements rather than hints: eight
     characters at least, both cases, letters with digits, and one symbol from
     @#$%!. The blocklist below still runs on top, because a policy that only
     counts character classes is satisfied by "Password1!" - the first line of
     every cracking dictionary. The ceiling exists so a novel cannot stall the
     KDF; 128 is double the 64 a verifier is required to accept.

     One concession to the Persian half of the app: a password with no Latin
     letters cannot be mixed-case, because the script has no case at all. The
     case rule counts as met when there is no Latin to case, and every other
     rule still applies, so a Persian password is asked for a number and a
     symbol exactly like an English one. */
  const MIN_PASS = 8, MAX_PASS = 128;
  const SPECIAL = '@#$%!';
  /* The class is built from that one string, so the set the message names and
     the set the rule tests cannot drift apart. */
  const SPECIAL_RE = new RegExp('[' + SPECIAL.replace(/[\\\]^-]/g, '\\$&') + ']');

  /* The rules in the order the card draws them: one segment of the meter and
     one line of the list each, so the bar and the ticks cannot disagree. */
  const RULES: [string, string][] = [
    ['length', 'دست‌کم ۸ نویسه'],
    ['case', 'حرف بزرگ و کوچک'],
    ['digits', 'حرف و رقم'],
    ['special', 'یکی از @ # $ % !'],
  ];

  function ruleCheck(pass: any): Record<string, boolean> {
    const p = String(pass || '');
    const latin = /[A-Za-z]/.test(p);
    return {
      length: p.length >= MIN_PASS && p.length <= MAX_PASS,
      case: latin ? /[A-Z]/.test(p) && /[a-z]/.test(p) : p.length > 0,
      digits: /[A-Za-z\u0600-\u06FF]/.test(p) && /[0-9]/.test(p),
      special: SPECIAL_RE.test(p),
    };
  }

  /* An address, checked as far as it can be without a mail server: one @, a
     dotted domain, no spaces. Anything stricter rejects addresses that are
     legal, and anything looser accepts typos that make recovery impossible. */
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;
  function emailProblem(email: any) {
    const e = String(email || '').trim();
    if (!e) return ['ایمیلت را وارد کن تا این حساب قابل بازیابی باشد.',
                    'Enter your email, so this account can be recovered.'];
    if (e.length > 254) return ['این ایمیل از بلندترین نشانی ممکن هم بلندتر است.',
                                'That email is longer than any address can be.'];
    if (!EMAIL_RE.test(e)) return ['این شکل یک نشانی ایمیل نیست.',
                                   'That does not look like an email address.'];
    return null;
  }

  /* The passwords a cracker tries first. Short on purpose - a real blocklist
     is megabytes and this file ships offline - but it covers the shapes people
     reach for: the classics, their keyboard-walk cousins, and the padded ones
     ("password123456") that a length rule alone would wave through. Compared
     after folding: case, separators and the usual leet substitutions. */
  const WEAK_PASSWORDS = [
    'password', 'passw0rd', 'passwordpassword', 'qwerty', 'qwertyuiop',
    'letmein', 'welcome', 'iloveyou', 'admin', 'administrator', 'monkey',
    'dragon', 'sunshine', 'princess', 'football', 'baseball', 'superman',
    'trustnoone', 'abc123', 'abcdefghijk', '123456789012', '1234567890123',
    'qwertyuiopas', 'asdfghjklzxc', 'zxcvbnmasdf', 'correcthorsebattery',
    'changeme', 'secretpassword', 'mypassword', 'thisismypassword',
    'fluentify', 'iraniraniran', 'iran123456789', 'tehran1234567',
  ];

  /* One normal form for both jobs: lower-case, fold the substitutions that turn
     a blocked word into a "new" one, then drop everything that is not a letter
     or a digit. "@" becomes "a" before it can be stripped, which is the whole
     point - P@ssw0rd is a password, not a consonant cluster.
     A second form drops trailing digits, so "password1234" and
     "qwertyuiop2024" stop being different passwords. */
  function leetFold(pass: any) {
    let raw = String(pass).toLowerCase();
    /* A trailing run of digits is padding, not spelling - but only when a word
       is left behind it, so "123456789012" is still its own password. */
    const tail = raw.match(/\d{2,}$/);
    if (tail && raw.length - tail[0].length >= 3) raw = raw.slice(0, -tail[0].length);
    return raw
      .replace(/[0]/g, 'o').replace(/[1!|]/g, 'l').replace(/[3]/g, 'e')
      .replace(/[4@]/g, 'a').replace(/[5$]/g, 's').replace(/[7]/g, 't')
      .replace(/[^a-z0-9\u0600-\u06FF]/g, '');
  }
  function passForms(pass: any) {
    /* Three readings, because all three are real: the password as typed, the
       same with the padded digits off ("password123456"), and the folded one
       ("P@ssw0rd1234"). A blocked word is blocked in any of them. */
    const raw = String(pass).toLowerCase();
    const plain = raw.replace(/[^a-z0-9\u0600-\u06FF]/g, '');
    return [plain, plain.replace(/\d+$/, ''), leetFold(pass)];
  }

  function weakReason(pass: any, user: any, name: any) {
    const forms = passForms(pass);
    if (!forms[0]) return ['یک گذرواژه انتخاب کن، نه فقط نشانه.', 'Choose a password, not punctuation.'];
    for (const form of forms) {
      if (form && WEAK_PASSWORDS.indexOf(form) !== -1) {
        return ['این گذرواژه در اولین فهرستی است که هر نفوذگر امتحان می‌کند؛ یکی دیگر انتخاب کن.',
                'That password is on every list a cracker tries first. Pick another.'];
      }
    }
    if (/^(.)\1+$/.test(pass)) {
      return ['یک نویسهٔ تکراری گذرواژه نیست.', 'One repeated character is not a password.'];
    }
    const u = leetFold(user || '');
    if (u.length >= 3 && forms[0].indexOf(u) !== -1) {
      return ['گذرواژه را از نام کاربری نساز.',
              'Do not build the password out of your username.'];
    }
    const parts = String(name || '').toLowerCase().split(/\s+/)
      .map((w) => leetFold(w)).filter((w) => w.length >= 3);
    for (const part of parts) {
      if (forms[0].indexOf(part) !== -1) {
        return ['گذرواژه را از نام خودت نساز.',
                'Do not build the password out of your name.'];
      }
    }
    /* A run of one key is the other thing a length rule waves through:
       "aaaaaaaaaaaa" is caught above, "abcdabcdabcd" and "qwertyqwerty" here. */
    if (/^(.{2,6})\1+$/.test(pass)) {
      return ['الگوی تکراری حدس‌زدنی است؛ یک عبارت به کار ببر.',
              'A repeated pattern is easy to guess. Use a phrase instead.'];
    }
    return null;
  }

  /* 0-4 for the meter: one segment per requirement met, so the bar says the
     same thing as the tick list. Nothing here is a promise about entropy,
     which is why the top label says "strong", not "unbreakable". */
  function strength(pass: any, user: any, name: any) {
    const p = String(pass || '');
    const rules = ruleCheck(p);
    if (!p) {
      return {score: 0, label: 'خالی', labelFa: 'Empty', ok: false,
              weak: false, rules};
    }
    let score = RULES.filter(([key]) => rules[key]).length;
    const weak = weakReason(p, user, name);
    if (weak) score = 0;
    score = Math.max(0, Math.min(4, score));
    const labels: string[][] = [['بسیار ضعیف', 'Too weak'], ['ضعیف', 'Weak'],
                    ['قابل قبول', 'Fair'], ['خوب', 'Good'], ['قوی', 'Strong']];
    /* A blocked password is not "too weak" - it can meet all four rules and
       still be the first thing a cracker tries - so the word has to say why. */
    if (weak) labels[0] = ['رایج', 'Too common'];
    const pick = labels[score] as string[];
    return {score, label: pick[0] ?? '', labelFa: pick[1] ?? '',
            ok: !weak && score === 4, weak: !!weak, rules};
  }

  /* Everything the password has to satisfy, in one list of complaints, so the
     gate and the recovery screen cannot drift apart: resetting a forgotten
     password is no more allowed to be weaker than choosing one. */
  function passwordProblems(pass: any, user: any, name: any) {
    const errors = [];
    if (pass.length < MIN_PASS) {
      errors.push(['گذرواژه: دست‌کم ۸ نویسه.',
                   'Password: at least ' + MIN_PASS + ' characters.']);
      return errors;
    }
    if (pass.length > MAX_PASS) {
      errors.push(['گذرواژه: حداکثر ۱۲۸ نویسه.',
                   'Password: ' + MAX_PASS + ' characters at most.']);
      return errors;
    }
    const weak = weakReason(pass, user, name);
    if (weak) { errors.push(weak); return errors; }
    /* The message names the rule that is actually missing, because "use a
       stronger password" tells the learner nothing about which of the four
       bars is not met. */
    const rules = ruleCheck(pass);
    const missing = RULES.filter(([key]) => !rules[key]).map(([, text]) => text.toLowerCase());
    if (missing.length) {
      errors.push(['گذرواژه باید حرف بزرگ و کوچک، حرف و رقم، و یکی از @#$%! را داشته باشد.',
                   'Password: also needs ' + missing.join(', ') + '.']);
    }
    return errors;
  }

  function validate(fields: any, hasAccount: any) {
    const name = String(fields.name || '').trim().replace(/\s+/g, ' ');
    const user = String(fields.user || '').trim();
    const pass = String(fields.pass || '');
    const pass2 = String(fields.pass2 || '');
    const email = String(fields.email || '').trim();
    /* One number, one purpose: age picks the experience, and it is required
       at sign-up because the app cannot choose between two interfaces on a
       guess. Checked here with the same function the gate uses. */
    const age = experience().cleanAge(fields.age);
    const errors = [];
    if (!hasAccount) {
      if (name.length < 2) errors.push(['نام و نام خانوادگی را وارد کن.', 'Enter your full name.']);
      /* No \p{L}: unicode property escapes throw at parse time on older
         WebViews, which would take the whole gate down. Digits are the only
         thing a name must not carry, and a name in any script must pass. */
      if (/[\d<>]/.test(name)) {
        errors.push(['نام نمی‌تواند رقم داشته باشد.', 'The name cannot contain digits.']);
      }
      const mail = emailProblem(email);
      if (mail) errors.push(mail);
      if (age == null) {
        errors.push(['سن را به‌صورت عددی درست بین ۰ تا ۱۲۰ بنویس.',
                     'Enter your age as a whole number from 0 to 120.']);
      }
    }
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(user)) {
      errors.push(['نام کاربری: ۳ تا ۳۲ حرف یا رقم، نقطه، خط تیره یا زیرخط.',
                   'Username: 3–32 letters, digits, dot, dash or underscore.']);
    }
    errors.push(...passwordProblems(pass, user, name));
    if (!hasAccount && pass !== pass2) {
      errors.push(['دو گذرواژه یکسان نیستند.', 'The two passwords do not match.']);
    }
    return {ok: errors.length === 0, errors, name, user, email, pass, age};
  }

  /* ---- the overlay ------------------------------------------------------ */
  function setTab(next: any) {
    tab = next;
    all('[data-authtab]').forEach((b) => {
      const on = b.dataset.authtab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      if (b.dataset.authtab === 'signup') b.disabled = !!account;
    });
    /* One rule for every element that belongs to a single tab, so a new
       sign-in-only control cannot silently show up while signing up. */
    all('[data-only]').forEach((n) => {
      n.hidden = n.dataset.only !== tab;
    });
    $('authh').textContent = tab === 'signup' ? 'حساب تازه بساز' : 'خوش برگشتی';
    $('authsub').textContent = tab === 'signup'
      ? 'یک حساب روی همین دستگاه؛ تا سطح و گواهی‌ات نام داشته باشد.'
      : 'وارد شو تا سطح، گواهی و جای تو در داستان‌ها بماند.';
    $('authsubmit').textContent = tab === 'signup' ? 'ساختن حساب' : 'ورود';
    $('authpass').setAttribute('autocomplete', tab === 'signup' ? 'new-password' : 'current-password');
    const meter = $('authmeter');
    if (meter) meter.hidden = tab !== 'signup';
    paintStrength();
    error('');
  }

  /* The meter is the rule, drawn: same function the submit path calls, so the
     bar cannot say "strong" about something the button will refuse. */
  function paintRulesInto(id: any, res: any) {
    const list = $(id);
    if (!list) return;
    list.innerHTML = RULES.map(([key, text]) =>
      '<li class="authrule' + (res.rules[key] ? ' on' : '') + '">' +
      '<i aria-hidden="true">✓</i>' + text + '</li>').join('');
  }

  function paintStrength() {
    const meter = $('authmeter');
    if (!meter) return;
    const label = $('authlabel');
    const pass = $('authpass') ? $('authpass').value : '';
    const res = strength(pass, $('authuser') ? $('authuser').value : '',
                        $('authname') ? $('authname').value : '');
    meter.dataset.score = String(pass ? res.score : 0);
    paintRulesInto('authrules', res);
    if (!label) return;
    if (!pass) {
      label.innerHTML = '<b>یک گذرواژه انتخاب کن</b> — هر چهار قاعدهٔ پایین باید تیک بخورد.';
      return;
    }
    label.innerHTML = '<b>' + res.label + '</b>' +
      '<bdi class="fa" dir="rtl" lang="fa">' +
      (res.ok ? 'خوب است؛ همین را نگه دار.'
              : res.weak ? 'این یکی در فهرست گذرواژه‌های رایج است؛ یکی دیگر بساز.'
              : 'قاعده‌ای که تیک نخورده باقی مانده است.') +
      '</bdi>';
  }

  function error(pair?: any, ok?: any) {
    const box = $('autherr');
    if (!box) return;
    if (!pair) { box.textContent = ''; box.classList.remove('ok'); return; }
    box.classList.toggle('ok', !!ok);
    box.innerHTML = `<div><bdi dir="rtl" lang="fa">${pair[0]}</bdi></div>`;
  }

  function show(nextTab: any, expired: any) {
    if (!bootReady()) {
      pendingShow = [nextTab, expired];
      whenBootDone(() => {
        if (!pendingShow) return;
        const held = pendingShow;
        pendingShow = null;
        show(held[0], held[1]);
      });
      return;
    }
    account = read(ACCOUNT, null) || account;
    $('auth').hidden = false;
    /* The plan card sits above everything and would cover the form: it steps
       behind the gate the moment the gate opens. */
    ports.home()?.behindGate?.(true);
    $('authexpired').hidden = !expired;
    setTab(account ? (nextTab || 'signin') : 'signup');
    $('authname').value = account ? account.name : '';
    $('authuser').value = account ? account.user : '';
    if ($('authemail')) $('authemail').value = account && account.email ? account.email : '';
    if ($('authage')) {
      $('authage').value = account && account.age != null ? String(account.age) : '';
    }
    setTimeout(() => {
      const target = tab === 'signup' ? $('authname') : $('authuser');
      if (target) target.focus({preventScroll: true});
    }, 60);
  }

  function hide() {
    pendingShow = null;
    $('auth').hidden = true;
    /* Signed in and inside: the plan withheld at the door can be offered now. */
    ports.home()?.behindGate?.(false);
    $('authpass').value = '';
    if ($('authpass2')) $('authpass2').value = '';
    if ($('authpass')) $('authpass').type = 'password';
    const reveal = $('authreveal');
    if (reveal) { reveal.textContent = 'نمایش'; reveal.setAttribute('aria-pressed', 'false'); }
    paintStrength();
    error('');
    showReset(false);
  }

  function touch(force: any) {
    if (!session || !isOpen(session, Date.now())) return;
    const now = Date.now();
    if (!force && now - lastTouch < 60000) return;
    lastTouch = now;
    session.seen = now;
    write(SESSION, session);
  }

  /* ---- recovery ---------------------------------------------------------
     A forgotten password on a device-local account has one honest shape: the
     device already holds the account, so ownership is proved by knowing what
     the account is - its username and the address on it - and not by a link.
     The two steps are separated so the new password fields only appear once
     the first answer was right. */
  let resetStep = 0, resetWho: any = null;

  function resetError(pair: any) {
    const box = $('reseterr');
    if (!box) return;
    box.innerHTML = pair
      ? `<div><bdi dir="rtl" lang="fa">${pair[0]}</bdi></div>` : '';
  }

  function paintReset() {
    const meter = $('resetmeter');
    if (!meter) return;
    const pass = $('resetpass') ? $('resetpass').value : '';
    const res = strength(pass, resetWho ? resetWho.user : '', resetWho ? resetWho.name : '');
    meter.dataset.score = String(pass ? res.score : 0);
    paintRulesInto('resetrules', res);
  }

  function paintResetStep() {
    const second = resetStep === 1;
    ['resetnew', 'resetnew2'].forEach((id) => {
      const el = $(id);
      if (el) el.hidden = !second;
    });
    const meter = $('resetmeter');
    if (meter) meter.hidden = !second;
    ['resetuser', 'resetmail'].forEach((id) => {
      const el = $(id);
      if (el) el.disabled = second;
    });
    const btn = $('resetsubmit');
    if (btn) btn.textContent = second ? 'ثبت گذرواژهٔ تازه' : 'ادامه';
    const head = $('reseth');
    if (head) head.textContent = second ? 'یک گذرواژهٔ تازه انتخاب کن' : 'گذرواژه را بازیابی کن';
    const sub = $('resetsubtext');
    if (sub) {
      sub.textContent = second
        ? 'همان چهار قاعدهٔ ثبت‌نام؛ نمک تازه است، پس هش قبلی از بین می‌رود.'
        : 'اول چیزی را که این دستگاه از حساب می‌داند تأیید کن، بعد گذرواژهٔ تازه انتخاب کن. چیزی جایی فرستاده نمی‌شود.';
    }
    paintReset();
  }

  function showReset(on: any) {
    const box = $('authreset');
    if (!box) return;
    box.hidden = !on;
    $('authform').hidden = !!on;
    const tabs = document.querySelector('.authtabs');
    if (tabs) (tabs as any).hidden = !!on;
    resetStep = 0;
    resetWho = null;
    ['resetuser', 'resetmail', 'resetpass', 'resetpass2'].forEach((id) => {
      const el = $(id);
      if (el) el.value = '';
    });
    resetError(null);
    paintResetStep();
    if (on) {
      const first = $('resetuser');
      if (first) setTimeout(() => first.focus({preventScroll: true}), 40);
    }
  }

  /* Recovery on a connected account asks the server to issue a one-time
     token. In production no token is returned to the page: it is delivered
     out of band by the operator's mail service, so the card says only that
     the request was accepted and never whether the account exists. */
  let resetToken = '';

  async function onlineResetSubmit() {
    resetError(null);
    if (resetStep === 0) {
      const typedUser = String(($('resetuser') || {}).value || '').trim();
      if (!typedUser) {
        resetError(['نام کاربری یا ایمیل را وارد کن.', 'Enter your username or email.']);
        return;
      }
      const go = $('resetsubmit');
      const label = go ? go.textContent : '';
      if (go) { go.disabled = true; go.textContent = 'در حال انجام…'; }
      try {
        const data = await cloud().request('/auth/password/forgot', {
          method: 'POST', auth: false, body: {email: typedUser}});
        if (data && data.reset_token) {
          resetToken = data.reset_token;
          resetWho = {user: typedUser, name: typedUser};
          resetStep = 1;
          paintResetStep();
          const next = $('resetpass');
          if (next) setTimeout(() => next.focus({preventScroll: true}), 40);
        } else {
          resetError(['اگر چنین حسابی وجود داشته باشد، راهنمای بازیابی فرستاده شد.',
                      'If that account exists, reset instructions have been sent. Ask an administrator if no email arrives.']);
        }
      } catch (err: any) {
        resetError(cloudPair(err));
      } finally {
        if (go) { go.disabled = false; go.textContent = label; }
      }
      return;
    }
    const pass = $('resetpass').value;
    const pass2 = $('resetpass2').value;
    const problems = passwordProblems(pass, resetWho ? resetWho.user : '', '');
    if (problems.length) { resetError(problems[0]); return; }
    if (pass !== pass2) {
      resetError(['دو گذرواژه یکسان نیستند.', 'The two passwords do not match.']);
      return;
    }
    const go = $('resetsubmit');
    const label = go ? go.textContent : '';
    if (go) { go.disabled = true; go.textContent = 'در حال انجام…'; }
    try {
      await cloud().request('/auth/password/reset', {
        method: 'POST', auth: false,
        body: {token: resetToken, password: pass}});
      resetToken = '';
      showReset(false);
      setTab('signin');
      error(['گذرواژه عوض شد؛ با گذرواژهٔ تازه وارد شو.',
             'Password changed. Sign in with the new one.'], true);
    } catch (err: any) {
      resetError(cloudPair(err));
    } finally {
      if (go) { go.disabled = false; go.textContent = label; }
    }
  }

  async function resetSubmit() {
    if (online()) return onlineResetSubmit();
    resetError(null);
    if (resetStep === 0) {
      const stored = read(ACCOUNT, null);
      if (!stored) {
        resetError(['روی این دستگاه حسابی برای بازیابی نیست.',
                    'There is no account on this device to recover.']);
        return;
      }
      const typedUser = String(($('resetuser') || {}).value || '').trim().toLowerCase();
      if (typedUser !== String(stored.user).toLowerCase()) {
        resetError(['این نام کاربری با نام ذخیره‌شده یکی نیست.',
                    'That username is not the one saved here.']);
        return;
      }
      /* The address, or the name for an account made before an email was
         asked for. Both are things only the owner of the account knows, and
         there is no server here that could verify anything stronger. */
      const typedMail = String(($('resetmail') || {}).value || '').trim().toLowerCase();
      const known = [stored.email, stored.name]
        .map((v) => String(v || '').trim().toLowerCase()).filter(Boolean);
      if (!typedMail || known.indexOf(typedMail) === -1) {
        resetError(['این نشانی، ایمیل این حساب نیست.',
                    'That is not the email on this account.']);
        return;
      }
      resetWho = stored;
      resetStep = 1;
      paintResetStep();
      const next = $('resetpass');
      if (next) setTimeout(() => next.focus({preventScroll: true}), 40);
      return;
    }

    const pass = $('resetpass').value;
    const pass2 = $('resetpass2').value;
    const problems = passwordProblems(pass, resetWho.user, resetWho.name);
    if (problems.length) { resetError(problems[0]); return; }
    if (pass !== pass2) {
      resetError(['دو گذرواژه یکسان نیستند.', 'The two passwords do not match.']);
      return;
    }
    if (!canHash()) {
      resetError(['این مرورگر نمی‌تواند گذرواژه را امن نگه دارد.',
                  'This browser cannot store a password securely.']);
      return;
    }
    const go = $('resetsubmit');
    const label = go ? go.textContent : '';
    if (go) { go.disabled = true; go.textContent = 'در حال انجام…'; }
    try {
      /* A new salt as well as a new hash: the old salt is what made the old
         hash checkable, so it does not survive the reset. */
      const salt = newSalt();
      const hash = await derive(pass, salt, ITER);
      const next = Object.assign({}, resetWho, {salt, hash, iter: ITER});
      write(ACCOUNT, next);
      account = next;
      session = {at: Date.now(), seen: Date.now(), user: next.user};
      write(SESSION, session);
      lastTouch = Date.now();
      showReset(false);
      hide();
      document.dispatchEvent(new CustomEvent('fluentify:signed-in', {detail: {name: next.name}}));
      if (document.getElementById('acbody')) paintAccount();
    } catch (err: any) {
      console.error('reset:', err);
      resetError(['ذخیرهٔ گذرواژهٔ تازه انجام نشد.',
                  'Could not save the new password.']);
    } finally {
      if (go) { go.disabled = false; go.textContent = label; }
    }
  }

  async function submit(e: any) {
    e.preventDefault();
    const submitBtn = $('authsubmit');
    const has = tab === 'signin';
    const fields = {
      name: $('authname').value,
      user: $('authuser').value,
      email: $('authemail') ? $('authemail').value : '',
      pass: $('authpass').value,
      pass2: $('authpass2').value,
      age: $('authage') ? $('authage').value : '',
    };
    const {ok, errors, name, user, email, pass, age} = validate(
      {name: fields.name, user: fields.user, email: fields.email,
       pass: fields.pass, pass2: fields.pass2, age: fields.age}, has);
    if (!ok) { error(errors[0]); return; }

    /* Online first: the server is the authority for a connected account.
       An account created before this server existed is proven with the hash
       already on the device, then moved across once, so nobody loses their
       progress to the migration. */
    if (online()) {
      if (submitBtn.disabled) return;
      submitBtn.disabled = true;
      const onlineLabel = submitBtn.textContent;
      submitBtn.textContent = 'در حال انجام…';
      try {
        let who = null;
        if (has) {
          try {
            who = await cloud().login(user, pass);
          } catch (loginErr: any) {
            const stored = read(ACCOUNT, null);
            const legacy = stored && stored.hash && canHash() &&
              stored.user.toLowerCase() === user.toLowerCase() &&
              (await derive(pass, stored.salt, stored.iter || ITER)) === stored.hash;
            if (!legacy) throw loginErr;
            try {
              who = await cloud().register({name: stored.name, username: stored.user,
                email: stored.email, password: pass, age: stored.age});
            } catch (migErr: any) {
              if (migErr.code === 'account_exists') who = await cloud().login(user, pass);
              else throw migErr;
            }
          }
        } else {
          who = await cloud().register({name, username: user, email, password: pass, age});
        }
        /* No password material is written: the account record is what the
           page needs offline, and the refresh credential is an HttpOnly
           cookie (web) or Keystore-protected (Android). */
        account = {name: who.name, user: who.username, email: who.email,
                   age: who.age, band: who.audience === 'kids' ? 'kids' : 'adults',
                   id: who.id, at: new Date().toISOString(), verified: true};
        write(ACCOUNT, account);
        session = {at: Date.now(), seen: Date.now(), user: account.user,
                   server: true, verifiedAt: Date.now()};
        write(SESSION, session);
        lastTouch = Date.now();
        hide();
        experience().onSignedIn();
        document.dispatchEvent(new CustomEvent('fluentify:signed-in', {detail: {name: account.name}}));
        if (document.getElementById('acbody')) paintAccount();
        try { await cloud().syncNow?.(); } catch (syncErr: any) { /* stays queued */ }
      } catch (err: any) {
        console.error('auth:', err);
        error(cloudPair(err));
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = onlineLabel;
      }
      return;
    }

    if (!canHash()) {
      error(['این مرورگر نمی‌تواند گذرواژه را امن نگه دارد. برنامه را روی https یا localhost باز کن.',
             'این مرورگر نمی‌تواند گذرواژه را امن نگه دارد. برنامه را روی https یا localhost باز کن.']);
      return;
    }

    submitBtn.disabled = true;
    const label = submitBtn.textContent;
    submitBtn.textContent = 'در حال انجام…';
    try {
      if (has) {
        const stored = read(ACCOUNT, null);
        if (!stored) { error(['هنوز حسابی روی این دستگاه نیست. یکی بساز.', 'No account on this device yet. Create one.']); return; }
        if (stored.user.toLowerCase() !== user.toLowerCase()) {
          error(['این نام کاربری با نام ذخیره‌شده یکی نیست.', 'That username is not the one saved here.']);
          return;
        }
        const digest = await derive(pass, stored.salt, stored.iter || ITER);
        if (digest !== stored.hash) {
          error(['گذرواژه نادرست است. گذرواژه به بزرگی و کوچکی حرف حساس است.', 'Wrong password. Passwords are case-sensitive.']);
          return;
        }
        account = stored;
      } else {
        if (read(ACCOUNT, null)) {
          error(['روی این دستگاه حسابی هست. به جای ساختن، وارد شو.',
                 'An account already exists on this device. Sign in instead.']);
          return;
        }
        const salt = newSalt();
        const hash = await derive(pass, salt, ITER);
        /* The band is written beside the age, not derived on every read: the
           account has to open in the same experience on a device that has
           never seen this browser's clock, and a stored answer is what makes
           that true. */
        account = {name, user, email, salt, hash, iter: ITER,
                   age, band: experience().bandFor(age), at: new Date().toISOString()};
        write(ACCOUNT, account);
      }
      session = {at: Date.now(), seen: Date.now(), user: account.user};
      write(SESSION, session);
      lastTouch = Date.now();
      hide();
      experience().onSignedIn();
      document.dispatchEvent(new CustomEvent('fluentify:signed-in', {detail: {name: account.name}}));
      if (document.getElementById('acbody')) paintAccount();
    } catch (err: any) {
      console.error('auth:', err);
      error(['ذخیرهٔ حساب انجام نشد.',
             'Could not save the account: ' + (err && err.message ? err.message : 'unknown error')]);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = label;
    }
  }

  function signOut() {
    if (online()) { try { cloud().logout(); } catch (e: any) { /* local sign-out still happens */ } }
    drop(SESSION);
    session = null;
    /* No session, no experience: the kids class comes off with the account it
       belonged to, so the sign-in card is never drawn in a child's palette. */
    experience().paint();
    show('signin', false);
  }

  /* ---- the account panel ------------------------------------------------
     A profile is read before it is edited, so the panel opens on who the
     learner is and what the time in the app has bought, and everything that
     changes something sits below it: the face, the badges, the password, the
     appearance, then the session facts and the two doors out. */

  /* The build number the page already publishes on window.AdultsUI, so the
     About page and a support note cannot claim a version the app is not. */
  function appVersion(): string {
    const v = (window as any).AdultsUI && (window as any).AdultsUI.version;
    return v ? String(v) : '1.1.0';
  }

  /* Says so once, right after the change lands; cleared by the next paint. */
  let passNotice = '';

  /* The goal choices repaint the page, so their confirmation has to survive
     that paint; it is cleared by the one after it. */
  let goalNotice = '';

  /* ---- learner memory and notification preferences ---------------------
     Both live on the server and are user-scoped. They load when their page
     is opened, and every change sends an explicit request before the panel
     repaints, so the UI never pretends a failed save worked. */
  let memoryItems: any[] | null = null;
  let memoryLoading = false;
  let memoryError = '';
  let memoryNotice = '';
  let memoryNoticeOk = true;
  let prefData: any = null;
  let prefLoading = false;
  let prefError = '';
  let prefNotice = '';
  let prefNoticeOk = true;

  function fmtDur(sec: any) {
    const m = Math.round((sec || 0) / 60);
    if (m < 60) return m + ' دقیقه';
    const h = Math.floor(m / 60), r = m % 60;
    return r ? h + ' ساعت و ' + r + ' دقیقه' : h + ' ساعت';
  }

  /* The whole report of the last level check, not only its band: the account
     is where a learner reads what that sitting actually produced. */
  function levelResult() {
    try {
      const raw = localStorage.getItem('fluentify.level.v2.result');
      const r = raw ? JSON.parse(raw) : null;
      return r && r.overall ? r : null;
    } catch (e: any) { return null; }
  }

  function levelBand() {
    const r = levelResult();
    return r ? String(r.overall) : '';
  }

  /* The kids/adults version switch. The card was removed from the root page
     and is restored here with a clearer card: a tinted icon tile, the room
     name and its note, and an active check chip. */
  function versionBlock(account: any): string {
    const now = experience().current() || experience().bandFor(experience().cleanAge(account.age)) || '';
    const rooms: [string, string, string, string][] = [
      ['kids', '🧸', 'کودکان', 'بازی و درس‌های کوتاه برای کودک'],
      ['adults', '🎓', 'بزرگسالان', 'دورهٔ کامل، گفت‌وگو و مرور'],
    ];
    return '<div class="ac-block ac-versions-block">' +
      '<div class="ac-blockh"><b lang="fa" dir="rtl">نسخه برنامه</b>' +
      '<small>نسخهٔ مناسب خودت را انتخاب کن</small></div>' +
      '<div class="ac-versions" role="group" aria-label="نسخه برنامه">' +
      rooms.map(([id, ico, label, note]) =>
        '<button type="button" class="ac-ver" data-ac="band" data-band="' + id + '" ' +
        'aria-pressed="' + (now === id ? 'true' : 'false') + '">' +
        '<span class="ac-ver-ico" aria-hidden="true">' + ico + '</span>' +
        '<span class="ac-ver-txt"><b lang="fa" dir="rtl">' + label + '</b>' +
        '<small>' + note + '</small></span>' +
        '<span class="ac-ver-tag">فعال</span>' +
        '</button>').join('') +
      '</div></div>';
  }

  /* The one switch in the app that changes the shell rather than a setting:
     the band is written, Experience repaints the page in place, and the panel
     is redrawn so the room that is now open says so. A child's room lands on
     its own home page - the account panel closes behind it - and an adult's
     room leaves the panel where it is, now reading "Fluentify". */
  /* A room is not a theme.

     Everything the shell builds at start-up is built for the band that was
     active at load: the chat's opening line is chosen once, its starter chips
     are rendered once, the toolbar labels are chosen once. Flipping the class
     underneath all of that left the other version's chat room on screen - an
     adult reading "Hi! I am Fluentify, your English friend" and a child's
     starter chips, which is exactly the bug this switch produced. So a switch
     is a new document: the chosen room is written to the account, the screen
     says what is happening, and the app comes back through its loading page
     in that room, with every section built for it from the first line. */
  /* The switch's own loading screen, drawn over the page it is leaving.
     Both rooms use the same sentence and spinner. The cover is drawn first
     and the page is never repainted under it: it goes on while the old room
     is still painted, opaque from its first frame, and the new room is
     written underneath it. */
  function coverScreen() {
    const old = document.getElementById('krestart');
    if (old && old.parentNode) (old.parentNode as Node).removeChild(old);
    const screen = document.createElement('div');
    screen.id = 'krestart';
    screen.className = 'krestart';
    screen.setAttribute('role', 'status');
    screen.setAttribute('aria-live', 'polite');
    screen.innerHTML =
      '<div class="kr-card">' +
      '<div class="kr-spin" aria-hidden="true"></div>' +
      '<b dir="rtl" lang="fa">در حال بارگذاری…</b>' +
      '</div>';
    document.body.appendChild(screen);
    return screen;
  }

  /* The cover alone, for a caller that will repaint and reload itself
     (Experience.submitAge and onSignedIn): drawn before that repaint, so
     the new room never shows bare. */
  function cover() {
    try { coverScreen(); return true; } catch (e: any) { return false; }
  }

  function restart(chosen: any) {
    const kids = chosen === 'kids';
    /* Both directions use the same loading cover for a beat before the reload,
       so the change of room never flashes a half-painted page. */
    const screen = coverScreen();
    try { ports.speech()?.stop(); } catch (e: any) { /* no voice */ }
    try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e: any) { /* no voice */ }
    /* The room is written now, under the opaque cover: the page underneath
       may repaint in the new room, but nobody can see it. */
    const before = experience().current();
    const wrote = experience().setBand(chosen);
    if (!wrote || experience().current() === before) {
      if (screen && screen.parentNode) screen.parentNode.removeChild(screen);
      return false;
    }
    document.body.classList.toggle('kids', kids);
    try { sessionStorage.setItem('fluentify.band.switch', '1'); } catch (e: any) { /* private */ }
    setTimeout(() => {
      try { location.reload(); } catch (e: any) { /* a frame that refuses to reload */ }
    }, 700);
    return true;
  }

  function switchBand(next: any) {
    const before = experience().current();
    const target = next === 'kids' ? 'kids' : 'adults';
    if (target === before) { paintAccount(); return; }
    if (!restart(target)) paintAccount();
  }

  function ageRow(account: any) {
    const age = experience().cleanAge(account.age);
    if (age == null) {
      return '<button class="lv-btn" data-ac="age" type="button" ' +
        'dir="rtl" lang="fa">سنت را بنویس</button>';
    }
    return '<span class="ac-age" dir="rtl" lang="fa">' + faNum(age) + ' ساله</span>';
  }

  /* Which face of the account panel is showing. Adults only have one; a child
     gets the simple page until a grown-up opens the full one, and the flag is
     reset every time the panel is opened so it always starts simple. */
  let acFull = false;

  /* ---- the settings screen --------------------------------------------
     Eight destinations, in three cards, each holding the blocks the panel
     already had. The panel is a settings page now, not one long profile:
     the root lists the destinations, a destination shows its own blocks,
     and the back row returns to the root. Nothing was rewritten on the
     way across: the same blocks, the same data-action names and the same
     storage keys, so every control keeps working where it landed. */
  type AcDest = 'goal' | 'store' | 'general' | 'appearance' | 'notify' | 'invite' | 'support' | 'about';
  let acView: AcDest | 'root' = 'root';
  /* «برنامه من» holds three pages: the daily goal, the weekly plan and the
     90-day usage chart. */
  let planView: 'daily' | 'weekly' | 'progress' = 'daily';
  /* Inside the store the learner first sees two blocks: buy a subscription,
     buy tokens. A block opens its own page; the back row returns here. */
  let storeView: 'root' | 'subscription' | 'tokens' = 'root';
  /* When the market opens from Chat, Home or a section, Back returns there
     instead of landing on the account root. `null` means Chat. */
  let storeBackSet = false;
  let storeBackPanel: string | null = null;

  /* One silhouette per destination, drawn in the same 24x24 frame and the
     same stroke weight, so the eight read as one set rather than as eight
     borrowed glyphs: a dated page for the day, an awning for the stall,
     sliders for the base settings, a half-lit disc for the display, a bell
     inside its bubble for the messages, a pair and a plus for the invite, a
     headset for support, and an open book for the story. */
  const AC_ICON: Record<AcDest, string> = {
    goal: '<rect x="3.4" y="5.2" width="17.2" height="15.4" rx="3"/><path d="M8 3.4v3.4M16 3.4v3.4M3.4 10.6h17.2"/><path d="M8.6 15.2l2.4 2.4 4.4-4.6"/>',
    store: '<path d="M4 9.6h16l-1.2-4.2a1.6 1.6 0 0 0-1.6-1.2H6.8A1.6 1.6 0 0 0 5.2 5.4Z"/><path d="M5 9.6v8.6a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8V9.6"/><path d="M9.4 20v-4.6h5.2V20"/>',
    general: '<path d="M3.4 9h17.2M3.4 15h17.2"/><circle cx="9" cy="9" r="2.4" fill="currentColor" stroke="none"/><circle cx="16" cy="15" r="2.4" fill="currentColor" stroke="none"/>',
    appearance: '<circle cx="12" cy="12" r="8.6"/><path d="M12 3.4a8.6 8.6 0 0 1 0 17.2Z" fill="currentColor" stroke="none"/><path d="M15.6 6.4l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9Z"/>',
    notify: '<path d="M4.2 11.4a7.8 7.8 0 0 1 15.6 0v3.4l1.4 2.6H2.8l1.4-2.6Z"/><path d="M9.6 17.4a2.6 2.6 0 0 0 4.8 0"/><path d="M12 3.6V6"/>',
    invite: '<circle cx="9" cy="8.4" r="3.4"/><path d="M3 19.6a6 6 0 0 1 12 0"/><path d="M17.6 6.4v5.2M15 9h5.2"/>',
    support: '<path d="M4.4 14.6v-2.2a7.6 7.6 0 0 1 15.2 0v2.2"/><rect x="2.8" y="13.2" width="4" height="6" rx="2"/><rect x="17.2" y="13.2" width="4" height="6" rx="2"/><path d="M19.6 19.2a3.4 3.4 0 0 1-3.4 2.4h-2"/>',
    about: '<path d="M12 6.4C9.8 4.8 6.6 4.4 3.6 5.2v13c3-.8 6.2-.4 8.4 1.2 2.2-1.6 5.4-2 8.4-1.2v-13c-3-.8-6.2-.4-8.4 1.2Z"/><path d="M12 6.4v13"/>',
  };

  /* Each row carries its own colour, eight hues that stay apart from each
     other and from the palette's inks, so a badge is found by its colour
     before its glyph is read. They are declared with the palette, once per
     theme. */
  const AC_MENU: {items: [AcDest, string, string][]}[] = [
    {items: [
      ['goal', 'برنامه من', 'var(--ac-1)'],
      ['store', 'بازارچه', 'var(--ac-2)'],
    ]},
    {items: [
      ['general', 'تنظیمات پایه', 'var(--ac-3)'],
      ['appearance', 'شخصی‌سازی نمایش', 'var(--ac-4)'],
      ['notify', 'پیام‌ها و یادآوری‌ها', 'var(--ac-5)'],
    ]},
    {items: [
      ['invite', 'دعوت از دوستان', 'var(--ac-6)'],
      ['support', 'پشتیبانی و راهنمایی', 'var(--ac-7)'],
      ['about', 'داستان ما', 'var(--ac-8)'],
    ]},
  ];

  const AC_TITLE: Record<AcDest, string> = {
    goal: 'برنامه من', store: 'بازارچه', general: 'تنظیمات پایه',
    appearance: 'شخصی‌سازی نمایش', notify: 'پیام‌ها و یادآوری‌ها',
    invite: 'دعوت از دوستان', support: 'پشتیبانی و راهنمایی', about: 'داستان ما',
  };

  /* One row: a round colour badge on the right, the name, a chevron on the
     left. Right to left comes from the panel, not from this markup. */
  function acRow(id: AcDest, faText: string, colour: string): string {
    return '<button type="button" class="ac-row" data-ac="nav" data-dest="' + id + '">' +
      '<span class="ac-ico" style="--c:' + colour + '" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round">' + (AC_ICON[id] || '') + '</svg></span>' +
      '<span class="ac-t">' + faText + '</span>' +
      '<span class="ac-chev" aria-hidden="true">‹</span></button>';
  }

  function acMenu(): string {
    return '<div class="ac-menu">' + AC_MENU.map((g) =>
      '<div class="ac-group">' +
      g.items.map(([id, label, colour]) => acRow(id, label, colour)).join('') +
      '</div>').join('') + '</div>';
  }

  /* A destination opens with its own name and the one control every page
     under the settings root needs: the way back. */
  function acSub(title: string, inner: string): string {
    return '<div class="ac-sub">' +
      '<div class="ac-subhead">' +
      '<button type="button" class="ac-back" data-ac="back" aria-label="بازگشت به تنظیمات">' +
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M5 12h13M12 5.5 18.5 12 12 18.5"/></svg></button>' +
      '<div><b>' + title + '</b></div>' +
      '</div>' + inner + '</div>';
  }

  /* The daily goal is a length of time, not a number of days: five, ten,
     fifteen, thirty minutes or an hour. Each length carries the name a
     learner earns at it and a mark of its own, so the row reads as five
     ranks rather than five numbers. This page and Home write the same key,
     so the two cannot disagree about it. */
  const GOAL_TIERS: {minutes: number; title: string; mark: string}[] = [
    {minutes: 5, title: 'آغازگر', mark:
      '<path d="M12 20.4v-6.2"/><path d="M12 14.2C12 10.6 9.4 8.2 5.8 8.2c0 3.6 2.6 6 6.2 6Z"/>' +
      '<path d="M12 14.2c0-3.2 2.4-5.4 5.6-5.4 0 3.2-2.4 5.4-5.6 5.4Z"/><path d="M8.4 20.4h7.2"/>'},
    {minutes: 10, title: 'استوار', mark:
      '<path d="M3.6 19.6h4.8v-4.6h4.8v-4.6h4.8V5.6"/><path d="M18 3.4 20.6 5.8 18 8.2"/>'},
    {minutes: 15, title: 'مصمم', mark:
      '<path d="M12 20.6c3.4 0 5.8-2.3 5.8-5.4 0-2.6-1.5-4.4-3-6-1.5-1.7-2.5-3-2.5-5.2-2.3 1.5-3.3 3.6-3.3 5.6 0 1.1.4 1.9.4 2.3 0 .8-.7 1.2-1.3.8-.5-.4-.8-1.1-.8-2.3-1.4 1.4-1.1 8.2 4.7 10.2Z"/>'},
    {minutes: 30, title: 'پیشتاز', mark:
      '<path d="m7.4 5.6 6.4 6.4-6.4 6.4"/><path d="m13.4 5.6 6.4 6.4-6.4 6.4"/>'},
    {minutes: 60, title: 'شکست‌ناپذیر', mark:
      '<path d="M12 3.4 19 5.8v6c0 4-3 7.4-7 8.8-4-1.4-7-4.8-7-8.8v-6Z"/>' +
      '<path d="m9.2 11.8 2 2 3.6-3.8"/>'},
  ];
  const GOAL_MINUTES = GOAL_TIERS.map((t) => t.minutes);

  function goalMinutes(): number {
    const raw = read('fluentify.home.goal.v1', null) || {};
    const n = Number(raw.minutes);
    return GOAL_MINUTES.indexOf(n) >= 0 ? n : 10;
  }

  function goalLabel(m: number): string {
    return m === 60 ? '۱ ساعت' : faNum(m) + ' دقیقه';
  }

  function goalTitle(m: number): string {
    const tier = GOAL_TIERS.filter((t) => t.minutes === m)[0];
    return tier ? tier.title : 'استوار';
  }

  function selectGoal(minutes: any): boolean {
    const n = Math.round(Number(minutes));
    if (GOAL_MINUTES.indexOf(n) < 0) return false;
    /* One field, written whole: the old weekly count is not carried along. */
    write('fluentify.home.goal.v1', {minutes: n});
    return true;
  }

  function faNum(n: number): string {
    return Number(n).toLocaleString('fa-IR');
  }

  /* The weekly plan card, built from the daily goal and the last level
     check. It follows the landing page's weekly plan card: calendar badge,
     week chip, a timetable with a time column and one column per day, the two
     quiet notes underneath and the dashed note at the foot. The table scrolls
     sideways on a phone instead of squeezing seven days into a few pixels. */
  const WEEK_SKILL_FA: Record<string, string> = {
    grammar: 'گرامر', vocabulary: 'واژگان', reading: 'خواندن',
    listening: 'شنیداری', writing: 'نوشتن', speaking: 'گفت‌وگو',
  };

  function weeklyBlock(goal: number, band: string, acc: any): string {
    const plan = buildWeeklyPlan(goal, levelResult(), acc && acc.at);
    const badge = plan.week ? 'هفتهٔ ' + faNum(plan.week) : 'هفتهٔ جاری';
    const dayHeads = plan.days.map((name, i) =>
      `<div class="ac-wk-day${i === plan.today ? ' is-today' : ''}">${esc(name)}</div>`).join('');
    const rowCells = plan.rows.map((row) =>
      `<div class="ac-wk-time">${faNum(row.minutes)} دقیقه</div>` +
      row.tasks.map((task, i) =>
        `<div class="ac-wk-task${i === plan.today ? ' is-today' : ''}">${esc(task)}</div>`).join('')
    ).join('');
    const focus = plan.weak && WEEK_SKILL_FA[plan.weak]
      ? `<span>تمرکز این هفته: ${esc(WEEK_SKILL_FA[plan.weak])}</span>` : '';
    const levelText = band
      ? `<span>سطح ${esc(band)}</span>`
      : `<span>سطح هنوز مشخص نیست</span>`;
    return `<div class="ac-block ac-weekly">
      <div class="ac-wk-head">
        <span class="ac-wk-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" ` +
          `stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">` +
          `<rect x="3.4" y="5.2" width="17.2" height="15.4" rx="3"/>` +
          `<path d="M8 3.4v3.4M16 3.4v3.4M3.4 10.6h17.2"/></svg></span>
        <div class="ac-wk-title"><b>برنامه هفتگی</b><small>سه جلسهٔ کوتاه در هر روز: مرور، تمرکز، تثبیت</small></div>
        <span class="ac-wk-badge">${esc(badge)}</span>
      </div>
      <p class="ac-wk-meta">${levelText}<span>${esc(goalLabel(goal))} در روز</span>${focus}</p>
      <div class="ac-wk-scroll" dir="rtl" lang="fa">
        <div class="ac-wk-table">
          <div class="ac-wk-corner">زمان</div>
          ${dayHeads}
          ${rowCells}
        </div>
      </div>
      <div class="ac-wk-notes">
        <span><i class="ac-wk-dot leaf" aria-hidden="true"></i>هر روز با مرور کارت‌ها شروع می‌شود</span>
        <span><i class="ac-wk-dot coral" aria-hidden="true"></i>جمعه: آزمون هفتگی و پاراگراف هفته</span>
      </div>
      <p class="ac-wk-hint">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ` +
          `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
          `<path d="m12 3 1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4Z"/></svg>
        <span>برنامه از سطح، هدف روزانه و ضعیف‌ترین مهارت تو در آزمون سطح ساخته می‌شود</span>
      </p>
    </div>`;
  }

  function durationText(sec: number): string {
    const minutes = Math.max(0, Math.round(sec / 60));
    if (minutes < 60) return faNum(minutes) + ' دقیقه';
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return faNum(hours) + ' ساعت' + (rest ? ' و ' + faNum(rest) + ' دقیقه' : '');
  }

  /* The 90-day usage trend behind «برنامه من -> پیشرفت من»: days on the
     x-axis, minutes of active app use on the y-axis. The data comes from
     Study's local per-day record, so the chart works offline too. */
  /* ---- «نقشهٔ راه من» ------------------------------------------------
     The learner's current level, the band they are working toward, what they
     can already do, and a realistic forecast from their daily goal. Progress
     here is based on the measured band, not on days opened. It sits above the
     90-day chart, in the same card and the same head as the rest of «برنامه من». */
  const ROAD_KEY = 'fluentify.level.target.v1';
  const ROAD_BANDS = ['PRE', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const ROAD_CAN: Record<string, string> = {
    PRE: 'واژه‌های روزمره را می‌شناسم و چند جملهٔ کوتاه می‌گویم.',
    A1: 'خودم را معرفی می‌کنم و از خودم و روزم با جمله‌های ساده می‌گویم.',
    A2: 'خرید، سفر و کارهای روزمره را با جمله‌های کوتاه انجام می‌دهم.',
    B1: 'از تجربه‌ها و نظرهایم می‌گویم و متن‌های ساده را می‌فهمم.',
    B2: 'در جلسه و مکالمهٔ طولانی شرکت می‌کنم و متن تخصصی می‌خوانم.',
    C1: 'روان و دقیق حرف می‌زنم و متن دشوار را با جزئیات می‌فهمم.',
    C2: 'نزدیک به زبان مادری: هر موقعیتی را با دقت و ظرافت اداره می‌کنم.',
  };
  const ROAD_SKILL_FA: Record<string, string> = {
    grammar: 'گرامر', vocabulary: 'واژگان', reading: 'خواندن',
    listening: 'شنیداری', writing: 'نوشتن', speaking: 'گفت‌وگو',
  };
  const ROAD_SECTION: Record<string, string> = {
    grammar: 'گرامر', vocabulary: 'واژگان', reading: 'راهبردهای خواندن',
    listening: 'شنیداری', writing: 'جمله‌ها و نوشتن', speaking: 'نقش‌بازی در گفت‌وگو',
  };

  /* ---- گزارش هفتگی من ------------------------------------------------
     One snapshot per Iranian week (Saturday first): the measured band and the
     skill bands. The card shows what the learner can do now, what moved since
     the previous snapshot, and the mistake class from the error log that still
     repeats. It is a report of ability, not of days opened. */
  const REPORT_KEY = 'fluentify.weekly.report.v1';

  function reportWeekKey(now: Date = new Date()): string {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const offset = (d.getDay() + 1) % 7; /* Saturday starts the week */
    d.setDate(d.getDate() - offset);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0');
  }

  function reportMistakes(): string[] {
    try {
      const raw = localStorage.getItem('fluentify.errors.v1');
      const log = raw ? JSON.parse(raw) : null;
      const events = log && Array.isArray(log.events) ? log.events : [];
      const counts: Record<string, {n: number; label: string}> = {};
      events.forEach((e: any) => {
        if (!e || !e.c) return;
        const k = String(e.c);
        const label = String(e.f || e.e || k);
        if (!counts[k]) counts[k] = {n: 0, label};
        const row = counts[k] as {n: number; label: string};
        row.n += 1;
        row.label = label;
      });
      return Object.keys(counts)
        .sort((a, b) => (counts[b] as {n: number}).n - (counts[a] as {n: number}).n)
        .slice(0, 3).map((k) => (counts[k] as {label: string}).label);
    } catch (e: any) { return []; }
  }

  function weeklyReportBlock(goal: number, band: string): string {
    const head =
      `<div class="ac-pg-head">
        <span class="ac-pg-ico" style="background: var(--ac-3)" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" ` +
          `stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">` +
          `<rect x="3.6" y="5" width="16.8" height="15.4" rx="3"/><path d="M3.6 9.8h16.8M8.2 3.2v3.4M15.8 3.2v3.4"/>` +
          `<path d="m8.6 15 2.2 2.2 4.4-4.6"/></svg></span>
        <div class="ac-pg-title"><b>گزارش هفتگی من</b><small>چه کاری اکنون می‌توانم، چه چیزی بهتر شد، چه چیزی هنوز می‌لرزد</small></div>
        <span class="ac-pg-badge">این هفته</span>
      </div>`;
    const currentIdx = ROAD_BANDS.indexOf(String(band || '').toUpperCase());
    if (currentIdx < 0) {
      return `<div class="ac-block ac-progress ac-weeklyreport">${head}` +
        `<p class="ac-empty">گزارش هفتگی پس از آزمون سطح ساخته می‌شود. ` +
        `یک آزمون کوتاه بده تا ببینیم این هفته چه یاد گرفته‌ای و چه چیزی را باید بیشتر تمرین کنی.</p></div>`;
    }
    const result = levelResult();
    const current = ROAD_BANDS[currentIdx] || 'A1';
    const skillsNow: Record<string, string> = {};
    if (result && result.skills && typeof result.skills === 'object') {
      Object.keys(ROAD_SKILL_FA).forEach((name) => {
        const row = (result.skills as Record<string, any>)[name];
        if (row && typeof row === 'object' && row.band) {
          skillsNow[name] = String(row.band).toUpperCase();
        }
      });
    }
    const week = reportWeekKey();
    let history: any[] = [];
    const stored = read(REPORT_KEY, []);
    if (Array.isArray(stored)) history = stored.filter((h: any) => h && typeof h === 'object' && h.week);
    const prev = history.filter((h: any) => h.week !== week).slice(-1)[0] || null;
    /* Keep one snapshot per week, newest last, eight weeks at most. */
    history = history.filter((h: any) => h.week !== week);
    history.push({week, at: new Date().toISOString(), band: current, skills: skillsNow});
    write(REPORT_KEY, history.slice(-8));

    const improved: string[] = [];
    const rank = (b: any) => ROAD_BANDS.indexOf(String(b || '').toUpperCase());
    if (prev) {
      if (rank(prev.band) >= 0 && rank(prev.band) < currentIdx) {
        improved.push('سطح کلی: از ' + prev.band + ' به ' + current);
      }
      Object.keys(ROAD_SKILL_FA).forEach((name) => {
        const now = skillsNow[name];
        const before = prev.skills && prev.skills[name];
        if (now && before && rank(before) >= 0 && rank(now) > rank(before)) {
          improved.push(ROAD_SKILL_FA[name] + ': از ' + before + ' به ' + now);
        }
      });
    }
    const improvedHtml = !prev
      ? `<p class="ac-wr-note">این اولین گزارش هفتگی تو است. از هفتهٔ بعد، هر بهبودی اینجا ثبت می‌شود.</p>`
      : improved.length
        ? `<ul class="ac-wr-list" dir="rtl">${improved.map((row) =>
            `<li class="ac-wr-row up"><span class="ac-wr-tag">↑ بهتر شد</span><span>${esc(row)}</span></li>`).join('')}</ul>`
        : `<p class="ac-wr-note">در سطح کلی و مهارت‌ها هنوز تغییر تازه‌ای ثبت نشده. ` +
          `با همین برنامه یک هفتهٔ دیگر ادامه بده؛ مقدار تمرین روزانه‌ات ${esc(goalLabel(goal))} است.</p>`;
    const weak = weakestSkill(result);
    const weakFa = weak && ROAD_SKILL_FA[weak] ? ROAD_SKILL_FA[weak] : '';
    const mistakes = reportMistakes();
    const slips: string[] = [];
    if (weakFa) slips.push('مهارت ضعیف‌تر: ' + weakFa);
    mistakes.forEach((m) => slips.push('اشتباه پرتکرار: ' + m));
    const slipsHtml = slips.length
      ? `<ul class="ac-wr-list" dir="rtl">${slips.map((row) =>
          `<li class="ac-wr-row slip"><span class="ac-wr-tag">هنوز می‌لرزد</span><span>${esc(row)}</span></li>`).join('')}</ul>`
      : `<p class="ac-wr-note">اشتباه تکراری یا مهارت ضعیفی ثبت نشده. همین هفته یک آزمون کوتاه بده تا دقیق‌تر ببینیم.</p>`;
    return `<div class="ac-block ac-progress ac-weeklyreport">${head}
      <div class="ac-wr-sec" dir="rtl">
        <b class="ac-wr-h">اکنون می‌توانم</b>
        <p class="ac-wr-can"><span class="ac-road-lvl">${esc(current)}</span>${esc(ROAD_CAN[current] || '')}</p>
      </div>
      <div class="ac-wr-sec" dir="rtl">
        <b class="ac-wr-h">نسبت به هفتهٔ قبل</b>
        ${improvedHtml}
      </div>
      <div class="ac-wr-sec" dir="rtl">
        <b class="ac-wr-h">هنوز می‌لرزد</b>
        ${slipsHtml}
      </div>
    </div>`;
  }

  function roadmapBlock(goal: number, band: string): string {
    const head =
      `<div class="ac-pg-head">
        <span class="ac-pg-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" ` +
          `stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">` +
          `<path d="M5 19V7.5l5 3 4-5 5 3V19"/><path d="M5 19h14"/><circle cx="5" cy="7.5" r="1.4" fill="currentColor" stroke="none"/>` +
          `<circle cx="19" cy="8.5" r="1.4" fill="currentColor" stroke="none"/></svg></span>
        <div class="ac-pg-title"><b>نقشهٔ راه من</b><small>از سطح کنونی تا هدف، با گام‌های روشن</small></div>
        <span class="ac-pg-badge">نقشهٔ راه</span>
      </div>`;
    const currentIdx = ROAD_BANDS.indexOf(String(band || '').toUpperCase());
    if (currentIdx < 0) {
      return `<div class="ac-block ac-progress ac-road">${head}` +
        `<p class="ac-empty">نقشهٔ راه پس از آزمون سطح ساخته می‌شود. ` +
        `با یک آزمون کوتاه، سطح کنونی، هدف و ضعیف‌ترین مهارتت را می‌بینم.</p></div>`;
    }
    const result = levelResult();
    const current = ROAD_BANDS[currentIdx];
    const stored = String(read(ROAD_KEY, '') || '').toUpperCase();
    let targetIdx = ROAD_BANDS.indexOf(stored);
    if (targetIdx <= currentIdx) targetIdx = Math.min(ROAD_BANDS.length - 1, currentIdx + 2);
    const target = ROAD_BANDS[targetIdx];
    const remaining = targetIdx - currentIdx;
    const weeks = Math.max(1, Math.ceil((remaining * 3600) / (Math.max(5, goal) * 6)));
    const weak = weakestSkill(result);
    const nextStep = weak && ROAD_SECTION[weak] ? ROAD_SECTION[weak] : 'مرور کارت‌های امروز';
    const weakFa = weak && ROAD_SKILL_FA[weak] ? ROAD_SKILL_FA[weak] : '';
    const targetBtns = ROAD_BANDS.map((b, i) => {
      const disabled = i <= currentIdx;
      return `<button type="button" class="ac-road-opt${b === target ? ' on' : ''}" ` +
        `data-ac="target" data-band="${b}" ${disabled ? 'disabled' : ''} ` +
        `aria-pressed="${b === target}">${b}</button>`;
    }).join('');
    const steps = ROAD_BANDS.slice(currentIdx + 1, targetIdx + 1).map((b, i) =>
      `<li class="ac-road-step${i === 0 ? ' next' : ''}">` +
      `<span class="ac-road-lvl">${b}</span>` +
      `<span class="ac-road-can">${ROAD_CAN[b] || ''}</span></li>`).join('');
    const skills = result && result.skills && typeof result.skills === 'object'
      ? Object.keys(ROAD_SKILL_FA).map((name) => {
        const row = (result.skills as Record<string, any>)[name];
        if (!row || typeof row !== 'object' || !row.band) return '';
        const sBand = String(row.band).toUpperCase();
        const low = name === weak;
        return `<span class="ac-road-skill${low ? ' low' : ''}">` +
          `${ROAD_SKILL_FA[name]} <b>${esc(sBand)}</b></span>`;
      }).filter(Boolean).join('') : '';
    return `<div class="ac-block ac-progress ac-road">${head}
      <div class="ac-road-top" dir="rtl">
        <span class="ac-road-now"><small>سطح کنونی</small><b>${esc(current)}</b></span>
        <span class="ac-road-arrow" aria-hidden="true">←</span>
        <span class="ac-road-goal"><small>هدف تو</small><b>${esc(target)}</b></span>
      </div>
      <div class="ac-road-targets" role="group" aria-label="سطح هدف">${targetBtns}</div>
      <p class="ac-road-forecast">با ${esc(goalLabel(goal))} تمرین در روز، حدود ` +
        `<b>${faNum(weeks)} هفته</b> تا سطح ${esc(target)} فاصله داری. ` +
        `این تخمین با ۶۰ ساعت تمرین برای هر سطح حساب شده است.</p>
      <ul class="ac-road-list" dir="rtl">${steps}</ul>
      ${skills ? `<div class="ac-road-skills" dir="rtl">${skills}</div>` : ''}
      <p class="ac-road-next"><span>گام بعدی تو</span><b>${esc(nextStep)}</b>` +
        (weakFa ? `<small>برای تقویت ${esc(weakFa)}</small>` : '') + `</p>
    </div>`;
  }

  function progressBlock(): string {
    const source = study();
    const days = source && typeof source.history === 'function' ? source.history(90) : [];
    const chart = buildProgressChart(days);
    return `<div class="ac-block ac-progress">
      <div class="ac-pg-head">
        <span class="ac-pg-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" ` +
          `stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">` +
          `<path d="M4 19.5V5.5M4 19.5h16"/><path d="m7 15 4-4 3 2.5 4.5-6"/>` +
          `<circle cx="7" cy="15" r="1.2" fill="currentColor" stroke="none"/>` +
          `<circle cx="11" cy="11" r="1.2" fill="currentColor" stroke="none"/>` +
          `<circle cx="14" cy="13.5" r="1.2" fill="currentColor" stroke="none"/>` +
          `<circle cx="18.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/>` +
          `</svg></span>
        <div class="ac-pg-title"><b>نمودار پیشرفت من</b><small>روند استفادهٔ روزانه در ۹۰ روز گذشته</small></div>
        <span class="ac-pg-badge">۹۰ روز</span>
      </div>
      <p class="ac-pg-meta">
        <span>امروز: ${durationText(chart.todaySec)}</span>
        <span>بیشترین روز: ${faNum(Math.round(chart.bestSec / 60))} دقیقه</span>
        <span>روزهای فعال: ${faNum(chart.activeDays)} روز</span>
        <span>مجموع: ${durationText(chart.totalSec)}</span>
      </p>
      <div class="ac-pg-chart" dir="ltr">${renderProgressChart(chart)}</div>
    </div>`;
  }

  /* The terrarium at the left foot of the daily page: a small plant that
     grows inside a glass vase, with soil, a few stones and roots under the
     soil. The glass is painted in two parts - a faint body behind the plant,
     then only its rim and reflections in front - so the plant is never
     hidden behind the glass fill. Every part of the plant - stem, branches, leaves and bud - is
     drawn inside the vase's own clip, so no leaf can poke through the glass.
     The drawing is tighter than the vase box: the viewBox starts at the rim
     and ends at the shadow, so the vase sits on the page's bottom edge. It is not tied to today's progress: it grows up fresh every time this
     page opens, so the animation always runs from the soil to the leaves.
     The drawing itself is the user's, with its own natural colours mapped
     onto palette tokens where the checker allows only tokens, and unique
     gradient ids so it cannot clash with the older soil plant. The whole vase
     can be dragged a little along the shelf, as drawn. */
  function growthBlock(): string {
    const rootOff = (_i: number) => 0;
    return '<div class="goal-terrarium growth-footer done">' +
      '<svg class="terrarium-svg growth-scene" viewBox="0 -6 420 316" role="img" aria-label="گیاهی در حال رشد در یک گلدان شیشه‌ای">' +
      '<defs>' +
      '<linearGradient id="acGlass" x1="0" y1="0" x2="1" y2="0">' +
      '<stop class="terr-glass-a" offset="0"/><stop class="terr-glass-b" offset=".18"/><stop class="terr-glass-c" offset=".48"/><stop class="terr-glass-d" offset=".82"/><stop class="terr-glass-a" offset="1"/></linearGradient>' +
      '<linearGradient id="acSoil" x1="0" y1="0" x2="0" y2="1">' +
      '<stop class="terr-soil-a" offset="0"/><stop class="terr-soil-b" offset=".3"/><stop class="terr-soil-c" offset="1"/></linearGradient>' +
      '<linearGradient id="acSoilTop" x1="0" y1="0" x2="0" y2="1">' +
      '<stop class="terr-soiltop-a" offset="0"/><stop class="terr-soiltop-b" offset="1"/></linearGradient>' +
      '<linearGradient id="acStem" x1="0" y1="0" x2="1" y2="0">' +
      '<stop class="terr-stem-a" offset="0"/><stop class="terr-stem-b" offset=".5"/><stop class="terr-stem-a" offset="1"/></linearGradient>' +
      '<linearGradient id="acLeaf" x1="0" y1="1" x2="1" y2="0">' +
      '<stop class="terr-leaf-a" offset="0"/><stop class="terr-leaf-b" offset=".45"/><stop class="terr-leaf-c" offset="1"/></linearGradient>' +
      '<linearGradient id="acLeafLight" x1="0" y1="0" x2="1" y2="1">' +
      '<stop class="terr-leaflight-a" offset="0"/><stop class="terr-leaflight-b" offset="1"/></linearGradient>' +
      '<linearGradient id="acRoot" x1="0" y1="0" x2="1" y2="0">' +
      '<stop class="terr-root-a" offset="0"/><stop class="terr-root-b" offset=".5"/><stop class="terr-root-a" offset="1"/></linearGradient>' +
      '<clipPath id="acInsideVase"><path d="M113 65 Q108 78 110 110 L119 264 Q121 289 145 295 Q210 306 275 295 Q299 289 301 264 L310 110 Q312 78 307 65Z"/></clipPath>' +
      '<filter id="acSoftShadow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter></defs>' +
      '<ellipse class="terr-shadow" cx="210" cy="303" rx="104" ry="6" filter="url(#acSoftShadow)"/>' +
      '<g id="movingPlant" class="growth-plant">' +      '<path d="M113 65 Q108 78 110 110 L119 264 Q121 289 145 295 Q210 306 275 295 Q299 289 301 264 L310 110 Q312 78 307 65" fill="url(#acGlass)" stroke-width="1.8" class="terr-glass-body"/>' +

      '<g clip-path="url(#acInsideVase)">' +
      '<rect class="terr-inside" x="105" y="60" width="210" height="250"/>' +
      '<path d="M105 181 Q150 176 190 181 Q255 176 315 182 L315 310 L105 310Z" fill="url(#acSoil)"/>' +
      '<path d="M105 181 Q150 175 190 181 Q255 176 315 182 L315 194 Q255 190 190 194 Q150 189 105 195Z" fill="url(#acSoilTop)"/>' +
      '<path class="terr-layer" d="M105 216 Q170 205 215 215 Q270 207 315 218" fill="none" stroke-width="2"/>' +
      '<path class="terr-layer-dark" d="M105 252 Q170 244 215 252 Q270 245 315 253" fill="none" stroke-width="2"/>' +
      '<g class="terr-stones"><ellipse cx="145" cy="188" rx="4" ry="2"/><ellipse cx="175" cy="184" rx="2.5" ry="1.5"/><ellipse cx="255" cy="190" rx="4" ry="2"/><ellipse cx="278" cy="185" rx="2" ry="1.5"/></g>' +
      '<g class="terr-grains"><circle cx="155" cy="220" r="1.8"/><circle cx="262" cy="241" r="2.2"/><circle cx="196" cy="272" r="1.6"/></g>' +
      '<g class="roots terr-roots" fill="none" stroke-linecap="round" stroke="url(#acRoot)">' +
      '<path class="root terr-root r1" d="M210 180 C208 205 208 226 210 254 C212 271 205 285 201 296" stroke-width="4" stroke-dasharray="100" stroke-dashoffset="' + rootOff(0) + '"/>' +
      '<path class="root terr-root r2" d="M209 213 C191 223 180 240 174 259 C169 271 158 280 151 286" stroke-width="2.7" stroke-dasharray="100" stroke-dashoffset="' + rootOff(1) + '"/>' +
      '<path class="root terr-root r3" d="M211 230 C230 240 240 256 245 271 C250 282 263 287 270 293" stroke-width="2.8" stroke-dasharray="100" stroke-dashoffset="' + rootOff(2) + '"/>' +
      '<path class="root terr-root r4" d="M176 258 C164 255 153 258 145 268" stroke-width="1.8" stroke-dasharray="100" stroke-dashoffset="' + rootOff(3) + '"/>' +
      '<path class="root terr-root r5" d="M244 270 C258 260 270 260 281 266" stroke-width="1.8" stroke-dasharray="100" stroke-dashoffset="' + rootOff(4) + '"/>' +
      '<path class="root terr-root r6" d="M205 258 C193 267 191 279 188 289" stroke-width="1.6" stroke-dasharray="100" stroke-dashoffset="' + rootOff(5) + '"/>' +
      '</g>' +
      '<path class="mainStem terr-stem-path" d="M210 181 C202 166 218 154 210 138 C201 122 219 112 212 96 C204 80 220 70 226 58 C232 46 221 36 224 24 C226 15 220 9 214 4" fill="none" stroke="url(#acStem)" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="320" stroke-dashoffset="0"/>' +
      '<path class="branch terr-branch" d="M210 142 Q198 138 192 136" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="50" stroke-dashoffset="0"/>' +
      '<path class="branch terr-branch" d="M213 110 Q224 102 234 100" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="50" stroke-dashoffset="0"/>' +
      '<path class="branch terr-branch" d="M224 62 Q211 60 200 57" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="50" stroke-dashoffset="0"/>' +
      '<path class="branch terr-branch" d="M227 40 Q230 37 233 35" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="50" stroke-dashoffset="0"/>' +
      '<path class="branch terr-branch" d="M217 14 Q215 12 213 11" fill="none" stroke-width="2" stroke-linecap="round" stroke-dasharray="50" stroke-dashoffset="0"/>' +
      '<g class="plantLeaf terr-leaf leafOne leaf-left">' +
      '<path d="M191 137 C172 141 159 131 162 119 C167 107 187 116 191 131 Q193 135 191 137Z" fill="url(#acLeaf)"/>' +
      '<path class="terr-vein-light" d="M165 122 Q177 130 189 135" fill="none" stroke-width="1"/></g>' +
      '<g class="plantLeaf terr-leaf leafTwo leaf-right">' +
      '<path d="M234 101 C247 83 268 82 272 93 C276 104 255 116 236 109 Q233 105 234 101Z" fill="url(#acLeafLight)"/>' +
      '<path class="terr-vein-light" d="M237 106 Q254 95 270 92" fill="none" stroke-width="1"/></g>' +
      '<g class="plantLeaf terr-leaf leafThree leaf-left">' +
      '<path d="M199 57 C180 60 168 48 172 37 C177 25 196 37 199 51 Q201 55 199 57Z" fill="url(#acLeaf)"/>' +
      '<path class="terr-vein-light" d="M175 39 Q185 47 196 55" fill="none" stroke-width=".9"/></g>' +
      '<g class="plantLeaf terr-leaf leafFour leaf-right">' +
      '<path d="M233 35 C247 21 266 24 268 33 C269 44 250 52 235 46 Q232 40 233 35Z" fill="url(#acLeafLight)"/>' +
      '<path class="terr-vein-light" d="M236 41 Q252 30 265 31" fill="none" stroke-width=".9"/></g>' +
      '<g class="plantLeaf terr-leaf leafFive leaf-top">' +
      '<path d="M213 11 C196 13 187 4 191 -3 C196 -10 209 -1 213 7Z" fill="url(#acLeaf)"/>' +
      '<path class="terr-vein-light" d="M194 1 Q202 6 211 10" fill="none" stroke-width=".8"/></g>' +
      '<g class="bud terr-bud">' +
      '<path d="M218 12 Q225 -2 233 2 Q233 13 218 12Z"/></g>' +
      '</g>' +
      '<path class="terr-refl-strong" d="M125 84 Q120 112 127 172 L132 262" fill="none" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path class="terr-refl" d="M296 92 Q301 130 291 190" fill="none" stroke-width="2" stroke-linecap="round"/>' +
      '<path class="terr-refl-strong terr-refl-low" d="M140 290 Q210 307 280 290" fill="none" stroke-width="1.5"/>' +
      '<ellipse class="terr-rim" cx="210" cy="65" rx="98" ry="9" stroke-width="1.8"/>' +
      '<ellipse class="terr-rim-line" cx="210" cy="65" rx="90" ry="6" fill="none" stroke-width="1"/>' +
      '<path class="terr-bottom" d="M139 297 Q210 315 281 297" fill="none" stroke-width="2"/>' +
      '</g></svg></div>';
  }

  /* Dragging the terrarium along its shelf: the drawing hands over its own
     pointer, the vase moves a little either way and stays inside the page,
     and the hand closes while it holds. */
  function wireGrowth(): void {
    const svg = document.querySelector('.terrarium-svg') as any;
    const plant = document.getElementById('movingPlant') as any;
    if (!svg || !plant) return;
    let dragging = false;
    let startX = 0;
    let offset = 0;
    const pointerX = (event: any): number => {
      const ctm = svg.getScreenCTM && svg.getScreenCTM();
      if (!ctm) return 210 + offset;
      const point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      return point.matrixTransform(ctm.inverse()).x;
    };
    plant.addEventListener('pointerdown', (event: any) => {
      dragging = true;
      startX = pointerX(event) - 210 - offset;
      plant.classList.add('dragging');
      try { plant.setPointerCapture(event.pointerId); } catch (e: any) { /* no capture */ }
    });
    plant.addEventListener('pointermove', (event: any) => {
      if (!dragging) return;
      offset = Math.max(-55, Math.min(55, pointerX(event) - startX - 210));
      plant.setAttribute('transform', 'translate(' + offset + ' 0)');
    });
    const stop = () => {
      dragging = false;
      plant.classList.remove('dragging');
    };
    plant.addEventListener('pointerup', stop);
    plant.addEventListener('pointercancel', stop);
  }

  function ianaTimezones(current: string): string[] {
    let zones: string[] = [];
    try {
      const intlAny: any = Intl;
      if (typeof intlAny.supportedValuesOf === 'function') zones = intlAny.supportedValuesOf('timeZone');
    } catch (e: any) { zones = []; }
    if (!Array.isArray(zones) || !zones.length) {
      zones = ['Asia/Tehran', 'Asia/Dubai', 'Europe/Istanbul', 'Europe/London', 'Europe/Berlin',
        'Europe/Paris', 'America/New_York', 'America/Chicago', 'America/Los_Angeles',
        'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney'];
    }
    zones = zones.slice();
    if (zones.indexOf('UTC') < 0) zones.unshift('UTC');
    if (current && zones.indexOf(current) < 0) zones.unshift(current);
    return zones;
  }

  function memoryDisplay(value: any): string {
    if (typeof value === 'string') return value;
    try { return JSON.stringify(value); } catch (e: any) { return String(value == null ? '' : value); }
  }

  function memoryParse(raw: any): any {
    const text = String(raw == null ? '' : raw);
    const trimmed = text.trim();
    if (!trimmed) return '';
    if (trimmed[0] === '{' || trimmed[0] === '[' || trimmed[0] === '"') {
      try { return JSON.parse(trimmed); } catch (e: any) { return text; }
    }
    return text;
  }

  function memoryBlock(): string {
    const head = '<div class="ac-blockh"><b>حافظهٔ یادگیرنده</b>' +
      '<small>آنچه Fluenty دربارهٔ تو به یاد دارد</small></div>';
    if (!online()) {
      return '<div class="ac-block ac-mem">' + head +
        '<p class="ac-hint">حافظهٔ یادگیرنده روی حساب سرور نگه داشته می‌شود. ' +
        'برای دیدن و ویرایش آن، برنامه باید به سرور وصل باشد.</p></div>';
    }
    if (memoryLoading && memoryItems === null) {
      return '<div class="ac-block ac-mem">' + head +
        '<p class="ac-hint">در حال خواندن حافظه…</p></div>';
    }
    if (memoryError) {
      return '<div class="ac-block ac-mem">' + head +
        '<p class="ac-goalfb" role="alert">' + esc(memoryError) + '</p>' +
        '<div class="ac-actions" style="margin-top:9px">' +
        '<button type="button" class="lv-btn ghost" data-ac="mem-reload">تلاش دوباره</button></div></div>';
    }
    const items = Array.isArray(memoryItems) ? memoryItems : [];
    const rows = items.length ? items.map((item: any) => {
      const id = esc(item.id || '');
      const cat = esc(item.category || '');
      const key = esc(item.key || '');
      const when = String(item.updated_at || '').replace('T', ' ').slice(0, 16);
      return '<div class="ac-memrow" data-mem-id="' + id + '" data-mem-cat="' + cat + '" data-mem-key="' + key + '">' +
        '<div class="ac-memmeta"><b>' + cat + ' / ' + key + '</b>' +
        '<small>منبع: ' + esc(item.source || '—') + (when ? ' · ' + esc(when) : '') + '</small></div>' +
        '<input class="ac-memval" type="text" value="' + esc(memoryDisplay(item.value)) + '" ' +
        'aria-label="مقدار ' + key + '" dir="auto">' +
        '<div class="ac-memacts">' +
        '<button type="button" class="lv-btn" data-ac="mem-save">ذخیره</button>' +
        '<button type="button" class="lv-btn ghost" data-ac="mem-delete">حذف</button>' +
        '</div></div>';
    }).join('') : '<p class="ac-hint">هنوز چیزی در حافظهٔ یادگیرنده نیست.</p>';
    const notice = memoryNotice
      ? '<p class="' + (memoryNoticeOk ? 'ac-ok' : 'ac-goalfb') + '" role="status">' + esc(memoryNotice) + '</p>' : '';
    return '<div class="ac-block ac-mem">' + head +
      '<p class="ac-hint">این یادداشت‌ها فقط برای حساب تو هستند. مقدار را درست کن و ذخیره کن، یا رکوردی را که نمی‌خواهی حذف کن.</p>' +
      '<div class="ac-memlist">' + rows + '</div>' + notice +
      '<div class="ac-memadd"><b>افزودن یادداشت</b>' +
      '<div class="ac-memaddgrid">' +
      '<label class="authfield"><span>دسته</span><input id="acmemcat" type="text" maxlength="40" placeholder="context"></label>' +
      '<label class="authfield"><span>کلید</span><input id="acmemkey" type="text" maxlength="120" placeholder="goal"></label>' +
      '<label class="authfield"><span>مقدار</span><input id="acmemval" type="text" placeholder="…"></label>' +
      '</div>' +
      '<div class="ac-actions"><button type="button" class="lv-btn" data-ac="mem-add">افزودن به حافظه</button></div>' +
      '</div></div>';
  }

  async function loadMemory() {
    if (!online()) { memoryLoading = false; return; }
    memoryError = '';
    try {
      const data = await cloud().request('/learner-memory', {method: 'GET'});
      memoryItems = data && Array.isArray(data.items) ? data.items : [];
    } catch (err: any) {
      memoryItems = null;
      memoryError = cloudPair(err)[0] || 'درخواست انجام نشد.';
    } finally {
      memoryLoading = false;
      if (acView === 'general') paintAccount();
    }
  }

  async function saveMemory(mode: 'row' | 'add', btn?: any) {
    if (!online()) return;
    let category = '', key = '', raw = '';
    if (mode === 'row') {
      const row = btn && btn.closest ? btn.closest('.ac-memrow') : null;
      if (!row) return;
      const input = row.querySelector('.ac-memval');
      category = String(row.dataset.memCat || '');
      key = String(row.dataset.memKey || '');
      raw = input ? input.value : '';
    } else {
      const catEl = $('acmemcat'), keyEl = $('acmemkey'), valEl = $('acmemval');
      category = String(catEl && catEl.value ? catEl.value : '').trim() || 'context';
      key = String(keyEl && keyEl.value ? keyEl.value : '').trim();
      raw = valEl && valEl.value != null ? valEl.value : '';
      if (!key) {
        memoryNotice = 'کلید یادداشت را بنویس.';
        memoryNoticeOk = false;
        paintAccount();
        return;
      }
    }
    try {
      const data = await cloud().request('/learner-memory', {
        method: 'PUT',
        body: {category, key, value: memoryParse(raw), source: 'user'},
      });
      const item = data && data.item ? data.item : null;
      const current = Array.isArray(memoryItems) ? memoryItems : [];
      if (item && current.some((it: any) => it.id === item.id)) {
        memoryItems = current.map((it: any) => it.id === item.id ? item : it);
      } else if (mode === 'row') {
        memoryItems = current.map((it: any) => item && it.id === item.id ? item : it);
      } else {
        memoryItems = current.concat(item ? [item] : []);
      }
      memoryNotice = mode === 'row' ? 'یادداشت ذخیره شد.' : 'یادداشت تازه اضافه شد.';
      memoryNoticeOk = true;
      if (mode === 'add') {
        const c = $('acmemcat'), k = $('acmemkey'), v = $('acmemval');
        if (c) c.value = '';
        if (k) k.value = '';
        if (v) v.value = '';
      }
      paintAccount();
    } catch (err: any) {
      memoryNotice = cloudPair(err)[0] || 'درخواست انجام نشد.';
      memoryNoticeOk = false;
      paintAccount();
    }
  }

  async function deleteMemory(btn: any) {
    if (!online()) return;
    const row = btn && btn.closest ? btn.closest('.ac-memrow') : null;
    if (!row) return;
    const id = String(row.dataset.memId || '');
    if (!id) return;
    if (typeof window.confirm === 'function' &&
        !window.confirm('این یادداشت از حافظهٔ یادگیرنده حذف شود؟')) return;
    try {
      await cloud().request('/learner-memory', {method: 'DELETE', body: {id}});
      memoryItems = (Array.isArray(memoryItems) ? memoryItems : []).filter((it: any) => it.id !== id);
      memoryNotice = 'یادداشت حذف شد.';
      memoryNoticeOk = true;
      paintAccount();
    } catch (err: any) {
      memoryNotice = cloudPair(err)[0] || 'درخواست انجام نشد.';
      memoryNoticeOk = false;
      paintAccount();
    }
  }

  function notifyPage(): string {
    const head = '<div class="ac-blockh"><b>اعلان‌ها و یادآوری‌ها</b>' +
      '<small>پیام‌های Fluenty دربارهٔ پیشرفت و مرور</small></div>';
    if (!online()) {
      return '<div class="ac-block ac-prefs">' + head +
        '<p class="ac-hint">تنظیمات اعلان روی حساب سرور ذخیره می‌شود. ' +
        'برای تغییر آن، برنامه باید به سرور وصل باشد.</p></div>';
    }
    if (prefLoading && prefData === null) {
      return '<div class="ac-block ac-prefs">' + head +
        '<p class="ac-hint">در حال خواندن تنظیمات…</p></div>';
    }
    if (prefError) {
      return '<div class="ac-block ac-prefs">' + head +
        '<p class="ac-goalfb" role="alert">' + esc(prefError) + '</p>' +
        '<div class="ac-actions" style="margin-top:9px">' +
        '<button type="button" class="lv-btn ghost" data-ac="pref-reload">تلاش دوباره</button></div></div>';
    }
    const p = prefData || {};
    const tz = String(p.timezone || 'UTC');
    const options = ianaTimezones(tz).map((zone) =>
      '<option value="' + esc(zone) + '"' + (zone === tz ? ' selected' : '') + '>' + esc(zone) + '</option>').join('');
    const notice = prefNotice
      ? '<p class="' + (prefNoticeOk ? 'ac-ok' : 'ac-goalfb') + '" role="status">' + esc(prefNotice) + '</p>' : '';
    const enabled = p.enabled !== false;
    return '<div class="ac-block ac-prefs">' + head +
      '<p class="ac-hint">این تنظیم‌ها فقط برای حساب تو ذخیره می‌شوند. ساعت‌های ساکت و سقف هفتگی جلوی پیام‌های بی‌موقع را می‌گیرند.</p>' +
      '<label class="ac-check"><input id="acprefenabled" type="checkbox"' + (enabled ? ' checked' : '') +
      '><span>اعلان‌ها روشن باشند</span></label>' +
      '<div class="ac-prefgrid">' +
      '<label class="authfield"><span>شروع ساعت ساکت</span><input id="acprefstart" type="time" value="' + esc(p.quiet_hours_start || '22:00') + '"></label>' +
      '<label class="authfield"><span>پایان ساعت ساکت</span><input id="acprefend" type="time" value="' + esc(p.quiet_hours_end || '08:00') + '"></label>' +
      '<label class="authfield"><span>حداکثر در هفته</span><input id="acprefmax" type="number" min="0" max="20" value="' + esc(p.max_per_week != null ? p.max_per_week : 2) + '"></label>' +
      '<label class="authfield"><span>فاصلهٔ حداقل (ساعت)</span><input id="acprefcooldown" type="number" min="1" max="168" value="' + esc(p.cooldown_hours != null ? p.cooldown_hours : 24) + '"></label>' +
      '</div>' +
      '<label class="authfield"><span>منطقهٔ زمانی</span><select id="acpreftz">' + options + '</select></label>' +
      '<p class="ac-hint">مرز روز و ساعت‌های ساکت با همین منطقهٔ زمانی حساب می‌شوند. پیش‌فرض UTC است.</p>' +
      '<div class="ac-actions" style="margin-top:9px"><button type="button" class="lv-btn" data-ac="pref-save">ذخیرهٔ تنظیمات</button></div>' +
      notice + '</div>';
  }

  async function loadPreferences() {
    if (!online()) { prefLoading = false; return; }
    prefError = '';
    try {
      const data = await cloud().request('/notification-preferences', {method: 'GET'});
      prefData = data && data.preferences ? data.preferences : {};
    } catch (err: any) {
      prefData = null;
      prefError = cloudPair(err)[0] || 'درخواست انجام نشد.';
    } finally {
      prefLoading = false;
      if (acView === 'notify') paintAccount();
    }
  }

  async function savePreferences() {
    if (!online()) return;
    const enabledEl = $('acprefenabled');
    const startEl = $('acprefstart');
    const endEl = $('acprefend');
    const maxEl = $('acprefmax');
    const coolEl = $('acprefcooldown');
    const tzEl = $('acpreftz');
    const body = {
      enabled: !!(enabledEl && enabledEl.checked),
      quiet_hours_start: String(startEl && startEl.value ? startEl.value : '22:00'),
      quiet_hours_end: String(endEl && endEl.value ? endEl.value : '08:00'),
      max_per_week: Number(maxEl && maxEl.value !== '' ? maxEl.value : 2),
      cooldown_hours: Number(coolEl && coolEl.value !== '' ? coolEl.value : 24),
      timezone: String(tzEl && tzEl.value ? tzEl.value : 'UTC'),
    };
    try {
      const data = await cloud().request('/notification-preferences', {method: 'PUT', body});
      prefData = data && data.preferences ? data.preferences : body;
      prefNotice = 'تنظیمات ذخیره شد.';
      prefNoticeOk = true;
      paintAccount();
    } catch (err: any) {
      prefNotice = cloudPair(err)[0] || 'درخواست انجام نشد.';
      prefNoticeOk = false;
      paintAccount();
    }
  }

  function paintAccount(opts?: any) {
    const body = $('acbody');
    if (!body) return;
    if (opts && typeof opts.full === 'boolean') acFull = opts.full;
    const kidApi = kids();
    if (experience().kids() && !acFull && kidApi) {
      kidApi.me();
      return;
    }
    body.className = '';
    /* Repainting replaces every node in the panel, and a replaced panel starts
       at its top: picking a face three rows down threw the learner back to the
       name they had already read. Where the panel was standing is part of what
       the panel showed. */
    const panel = document.getElementById('acpanel');
    const keep = panel ? panel.scrollTop : 0;
    account = read(ACCOUNT, null) || account;
    session = read(SESSION, null) || session;
    if (!account) {
      body.innerHTML = `<p class="lv-sub">هنوز حسابی روی این دستگاه نیست.</p>
        <div class="ac-actions"><button class="lv-btn" data-ac="open">یکی بساز</button></div>`;
      return;
    }
    const stats = study().stats();
    const band = levelBand();
    const face = faces().current();
    const left = sessionLeft(session, Date.now());
    const days = Math.ceil(left / DAY);
    const signed = session ? new Date(session.seen) : null;
    const peak = Math.max(60, ...stats.week.map((d: any) => d.sec));
    /* Persian week, Saturday first: the page is Persian and right to left, so
       the bars are labelled the way an Iranian calendar reads. */
    const LETTERS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
    const week = stats.week.map((d: any) => {
      const h = Math.max(4, Math.round((d.sec / peak) * 100));
      return `<div class="ac-bar${d.sec >= 60 ? ' on' : ''}" title="${fmtDur(d.sec)}">` +
        `<i style="height:${h}%"></i><span>${LETTERS[d.day]}</span></div>`;
    }).join('');
    const faceList = faces().list;
    const tiles = Object.keys(faceList).map((id) =>
      `<button class="ac-av${id === face ? ' on' : ''}" type="button" data-avatar="${id}" ` +
      `aria-pressed="${id === face}">${faces().svg(id)}<b lang="fa" dir="rtl">${faceList[id]?.fa ?? faceList[id]?.en ?? ''}</b></button>`).join('');
    const joined = new Date(account.at).toLocaleDateString('fa-IR',
      {day: 'numeric', month: 'short', year: 'numeric'});
    const bandText = band || 'سطح هنوز مشخص نیست';
    const heroEmail = account.email
      ? `<p class="ac-contact" dir="ltr" lang="en">` +
        `<svg class="ac-mailico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">` +
        `<rect x="3" y="5" width="18" height="14" rx="3"></rect>` +
        `<path d="m4 8 8 5.5L20 8"></path></svg>` +
        `<span class="ac-mail">${esc(account.email)}</span></p>`
      : `<p class="ac-contact ac-contact-empty" dir="rtl" lang="fa">` +
        `<span class="ac-mail">ایمیلی روی این حساب نیست</span></p>`;
    const age = experience().cleanAge(account.age);
    const goal = goalMinutes();
    const loadMemNow = acView === 'general' && online() && memoryItems === null && !memoryLoading && !memoryError;
    const loadPrefsNow = acView === 'notify' && online() && prefData === null && !prefLoading && !prefError;
    if (loadMemNow) memoryLoading = true;
    if (loadPrefsNow) prefLoading = true;

    /* The profile summary stays at the root: it says who is signed in before
       any of the eight destinations is opened, and it is a reading, not a
       control. */
    const hero = `
      <section class="ac-hero" aria-label="پروفایل حساب">
        <div class="ac-face" data-ac="avatar-focus" role="img" aria-label="${faceList[face]?.fa ?? faceList[face]?.en ?? ''}">
          ${faces().svg(face)}</div>
        <div class="ac-heroid">
          <div class="ac-herohead">
            <p class="ac-name" dir="auto">${esc(account.name)}</p>
            <span class="ac-level" dir="auto" lang="${band ? 'en' : 'fa'}">${esc(bandText)}</span>
          </div>
          <p class="ac-user" dir="ltr" lang="en">@${esc(account.user)}</p>
          ${heroEmail}
          <div class="ac-herofoot">
            <div class="ac-tags" dir="rtl" lang="fa">
              <span class="ac-tag plain">${experience().kids() ? 'نسخهٔ کودکان' : 'دورهٔ بزرگسالان'}</span>
              <span class="ac-tag plain">عضو از ${joined}</span>
            </div>
            ${ageRow(account)}
          </div>
        </div>
      </section>`;

    /* ---- destination 1: برنامه من ---------------------------------------
       The daily goal and the weekly plan live under one block. The daily
       page keeps every control it had; the weekly page is the timetable card
       that follows the landing page's weekly plan card. */
    const dailyPage =
      `<div class="ac-stats">
        <div class="ac-stat"><b>${fmtDur(stats.total)}</b><span>مطالعه کرده‌ام</span></div>
        <div class="ac-stat"><b>${fmtDur(stats.today)}</b><span>امروز</span></div>
        <div class="ac-stat"><b>${stats.streak}</b><span>روز پیاپی</span></div>
        <div class="ac-stat"><b>${esc(band || '—')}</b><span>سطح</span></div>
      </div>
      <div class="ac-week" aria-label="هفت روز گذشته">${week}</div>

      <div class="ac-block">
        <div class="ac-blockh"><b>هدف روزانه</b><small>${goalTitle(goal)} · ${goalLabel(goal)} در روز</small></div>
        <div class="ac-goalopts" role="radiogroup" aria-label="هدف روزانه">
          ${GOAL_TIERS.map((t, i) =>
            `<button type="button" class="ac-goalopt${t.minutes === goal ? ' on' : ''}" ` +
            `style="--c: var(--ac-${i + 1 === 5 ? 8 : i + 1})" ` +
            `data-ac="goal-min" data-min="${t.minutes}" role="radio" ` +
            `aria-checked="${t.minutes === goal}">` +
            `<span class="ac-goalico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" ` +
            `stroke="currentColor" stroke-width="1.9" stroke-linecap="round" ` +
            `stroke-linejoin="round">${t.mark}</svg></span>` +
            `<span class="ac-goalmeta"><b>${t.title}</b><small>${goalLabel(t.minutes)}</small></span>` +
            `</button>`).join('')}
        </div>
        ${goalNotice ? `<p class="ac-goalfb">${goalNotice}</p>` : ''}
      </div>
      ${growthBlock()}`;

    const weeklyPage = weeklyBlock(goal, band, account);
    const progressPage = weeklyReportBlock(goal, band) + roadmapBlock(goal, band) + progressBlock();

    const planTabs =
      `<div class="ac-plan-tabs" role="tablist" aria-label="بخش‌های برنامه من">` +
      `<button type="button" role="tab" class="ac-plan-tab${planView === 'daily' ? ' on' : ''}" ` +
      `data-ac="plan-view" data-view="daily" aria-selected="${planView === 'daily'}">برنامه روزانه</button>` +
      `<button type="button" role="tab" class="ac-plan-tab${planView === 'weekly' ? ' on' : ''}" ` +
      `data-ac="plan-view" data-view="weekly" aria-selected="${planView === 'weekly'}">برنامه هفتگی</button>` +
      `<button type="button" role="tab" class="ac-plan-tab${planView === 'progress' ? ' on' : ''}" ` +
      `data-ac="plan-view" data-view="progress" aria-selected="${planView === 'progress'}">پیشرفت من</button>` +
      `</div>`;

    /* ---- destination 3: general ----------------------------------------- */
    const generalPage =
      `<div class="ac-block">
        <div class="ac-blockh"><b>هویت</b><small>همان‌گونه که روی گواهی دیده می‌شود</small></div>
        <div class="ac-facts">
          <div class="ac-fact"><span>نام کاربری</span><b><bdi dir="ltr">@${esc(account.user)}</bdi></b></div>
          <div class="ac-fact"><span>عضویت از</span><b>${joined}</b></div>
          <div class="ac-fact"><span>ایمیل</span><b>${esc(account.email || '—')}</b></div>
          <div class="ac-fact"><span>سن</span><b>${age == null ? '—' : age}</b></div>
        </div>
        <label class="authfield" style="margin-top:10px">
          <span>نام روی گواهی</span>
          <input id="acname" type="text" maxlength="60" value="${esc(account.name)}"></label>
        <div class="ac-actions" style="margin-top:9px">
          <button class="lv-btn" data-ac="save">ذخیرهٔ نام</button>
        </div>
      </div>

      <div class="ac-block">
        <div class="ac-blockh"><b>گذرواژه</b><small>همان چهار قاعدهٔ ثبت‌نام</small></div>
        <form class="ac-pass" id="acpass" autocomplete="off">
          <label class="authfield"><span>گذرواژهٔ کنونی</span>
            <input id="acpass0" type="password" data-secret autocomplete="current-password"></label>
          <label class="authfield"><span>گذرواژهٔ تازه</span>
            <input id="acpass1" type="password" data-secret autocomplete="new-password"></label>
          <div class="authrules" id="acpassrules" aria-live="polite"></div>
          <label class="authfield"><span>تکرار گذرواژهٔ تازه</span>
            <input id="acpass2" type="password" data-secret autocomplete="new-password"></label>
          <div class="ac-actions"><button class="lv-btn" type="submit">عوض‌کردن گذرواژه</button></div>
          <p class="ac-passerr" id="acpasserr" role="alert" hidden></p>
          ${passNotice ? `<p class="ac-ok">${passNotice}</p>` : ''}
        </form>
      </div>

      <div class="ac-block">
        <div class="ac-blockh"><b>نشست</b>
          <small>${left > 0 ? `${days} روز باقی مانده` : 'تمام شده'}</small></div>
        <div class="ac-facts">
          <div class="ac-fact"><span>وضعیت</span><b>${left > 0 ? 'باز' : 'تمام‌شده'}</b></div>
          <div class="ac-fact"><span>آخرین استفاده</span><b>${signed ? signed.toLocaleString('fa-IR', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : '—'}</b></div>
          <div class="ac-fact"><span>مدت</span><b>۷ روز</b></div>
          <div class="ac-fact"><span>ذخیره‌سازی</span><b>${online() && session && session.server ? 'سرور + همین دستگاه' : 'فقط همین دستگاه'}</b></div>
        </div>
        <div class="ac-actions" style="margin-top:10px">
          <button class="lv-btn ghost" data-ac="signout">خروج از حساب</button>
        </div>
      </div>
      ${memoryBlock()}`;

    /* ---- destination 4: appearance --------------------------------------- */
    const appearancePage =
      `${experience().kids() ? '' : `<div class="ac-block">
        <div class="ac-blockh"><b>رنگ صفحه</b><small>روشن یا تیره؛ انتخاب تو ذخیره می‌شود</small></div>
        <div class="ac-themes" role="group" aria-label="رنگ صفحه">
          <button type="button" class="ac-theme" data-ac="theme" data-theme-set="light"
                  aria-pressed="${theme().current() === 'light' ? 'true' : 'false'}">
            <span aria-hidden="true">☀️</span><b lang="fa" dir="rtl">روشن</b></button>
          <button type="button" class="ac-theme" data-ac="theme" data-theme-set="dark"
                  aria-pressed="${theme().current() === 'dark' ? 'true' : 'false'}">
            <span aria-hidden="true">🌙</span><b lang="fa" dir="rtl">تیره</b></button>
        </div>
      </div>`}

      ${experience().kids() ? `<div class="ac-block">
        <div class="ac-blockh"><b>حرکت کمتر</b><small>جنبش کمتر روی صفحه</small></div>
        <button type="button" class="lv-btn ghost ac-calm" data-ac="calm"
                aria-pressed="${anim().calm() ? 'true' : 'false'}">حالت آرام — حرکت کمتر</button>
      </div>` : ''}

      <div class="ac-block">
        <div class="ac-blockh"><b>نمایه</b><small>${faceList[face]?.fa ?? faceList[face]?.en ?? ''}</small></div>
        <div class="ac-avatars">${tiles}</div>
      </div>`;

    /* ---- destination 6: invite -------------------------------------------
       There is no referral code and no referral server in this build, and
       nothing here pretends otherwise: the one honest act is handing the app
       itself to someone, with the browser's own share sheet where it exists. */
    const invitePage =
      `<div class="ac-block">
        <div class="ac-blockh"><b>معرفی برنامه</b><small>بدون کد معرفی</small></div>
        <p class="ac-hint">این نسخه کد معرفی یا پاداش دعوت ندارد. اگر بخواهی، همین برنامه را با کسی که انگلیسی می‌خواند شریک شو.</p>
        <div class="ac-actions" style="margin-top:9px">
          <button class="lv-btn" data-ac="share">هم‌رسانی برنامه</button>
        </div>
        <p class="ac-goalfb" id="acsharefb" role="status" hidden></p>
      </div>`;

    /* ---- destination 7: support ------------------------------------------ */
    const supportPage =
      `<div class="ac-block">
        <div class="ac-blockh"><b>پشتیبانی</b><small>چیزی که باید همراه پیام بفرستی</small></div>
        <p class="ac-hint">در این نسخه هیچ کانال پشتیبانی وصل نشده است؛ پیام‌ها جایی فرستاده نمی‌شوند. اگر جایی پشتیبانی گرفتی، همین چند خط کار را سریع می‌کند.</p>
        <div class="ac-facts">
          <div class="ac-fact"><span>نام کاربری</span><b><bdi dir="ltr">@${esc(account.user)}</bdi></b></div>
          <div class="ac-fact"><span>سطح</span><b>${esc(band || '—')}</b></div>
          <div class="ac-fact"><span>نسخهٔ برنامه</span><b>${esc(appVersion())}</b></div>
          <div class="ac-fact"><span>ذخیره‌سازی</span><b>${online() && session && session.server ? 'سرور + همین دستگاه' : 'فقط همین دستگاه'}</b></div>
        </div>
        <div class="ac-actions" style="margin-top:9px">
          <button class="lv-btn ghost" data-ac="copy-diag">رونوشت این اطلاعات</button>
        </div>
        <p class="ac-goalfb" id="accopyfb" role="status" hidden></p>
      </div>`;

    /* ---- destination 8: about -------------------------------------------- */
    const aboutPage =
      `<div class="ac-story">
        <section class="ac-story-hero">
          <span class="ac-story-kicker">داستان ما</span>
          <h3 class="ac-story-title">از یادگیری یک زبان تا ساختن فرصت‌های بزرگ‌تر</h3>
          <p class="ac-story-lead">هر مسیر بزرگی، با یک نگاه متفاوت آغاز می‌شود.</p>
          <p class="ac-story-text">برای ما، این مسیر با یک باور شکل گرفت: یادگیری زبان انگلیسی نباید صرفاً به حفظ واژه‌ها، آموختن قواعد یا گذراندن چند دوره آموزشی محدود شود. زبان می‌تواند دریچه‌ای به دنیایی گسترده‌تر باشد؛ دنیای دانش، ارتباط، تجربه و فرصت‌هایی که گاهی مسیر زندگی انسان را تغییر می‌دهند.</p>
        </section>

        <div class="ac-story-grid2">
          <section class="ac-story-card">
            <span class="ac-story-index">۰۱</span>
            <h4>چرا فلوئنتیفای شکل گرفت</h4>
            <p>رسیدن به این فرصت‌ها همیشه آسان نیست. مسیر یادگیری برای بسیاری از افراد پراکنده و گاه خسته‌کننده است. هدف‌ها متفاوت‌اند، نیازها یکسان نیستند و هر فرد با سرعت و شیوهٔ خاص خود پیشرفت می‌کند؛ اما تجربه‌های آموزشی معمولاً فرصت کافی برای دیدن این تفاوت‌ها ندارند.</p>
            <p>ما به این فکر کردیم که یادگیری می‌تواند شکل دیگری داشته باشد؛ تجربه‌ای که از نیازهای واقعی انسان آغاز شود، با مسیر رشد او هماهنگ باشد و در هر مرحله امکان پیشرفت بیشتری فراهم کند.</p>
            <blockquote class="ac-story-quote">فلوئنتیفای از دل همین نگاه متولد شد.</blockquote>
          </section>

          <section class="ac-story-card">
            <span class="ac-story-index">۰۲</span>
            <h4>یادگیری، فراتر از یک مقصد</h4>
            <p>ما باور داریم یادگیری زمانی ارزشمندتر می‌شود که به بخشی از زندگی تبدیل شود؛ نه فعالیتی محدود به یک دوره، یک کلاس یا یک مقطع زمانی.</p>
            <p>هر فرد در نقطه‌ای متفاوت شروع می‌کند و برای رسیدن به مقصدی متفاوت تلاش می‌کند. کودکی که نخستین واژه‌ها را کشف می‌کند، نوجوانی که افق‌های تازه‌ای پیش روی خود می‌بیند و بزرگسالی که برای تحصیل، کار، سفر یا ارتباط مؤثرتر تلاش می‌کند، همگی به مسیری متناسب با نیازهای خود احتیاج دارند.</p>
            <p class="ac-story-note">فلوئنتیفای با توجه به تفاوت‌های سنی، سطح زبانی و اهداف یادگیری طراحی شده است. یادگیری با رشد فرد متوقف نمی‌شود؛ همراه با تغییر نیازها و بلندتر شدن هدف‌ها، مسیرهای تازه‌ای پیش روی او قرار می‌گیرد.</p>
          </section>
        </div>

        <section class="ac-story-card ac-story-skills">
          <span class="ac-story-index">۰۳</span>
          <h4>از دانستن تا توانستن</h4>
          <p>دانستن یک زبان با توانایی استفاده از آن تفاوت دارد. هدف ما فقط آموزش واژگان، قواعد دستوری یا ارائه تمرین‌های بیشتر نیست؛ آنچه اهمیت دارد، تبدیل آموخته‌ها به مهارت‌هایی است که در زندگی واقعی معنا پیدا می‌کنند.</p>
          <div class="ac-story-chips" aria-label="مهارت‌های زبان">
            <span>واژگان</span><span>دستور زبان</span><span>خواندن</span><span>نوشتن</span><span>شنیدن</span><span>صحبت کردن</span>
          </div>
          <p class="ac-story-quote">موفقیت زمانی معنا پیدا می‌کند که زبان‌آموز بتواند آموخته‌هایش را در جهان واقعی به کار بگیرد؛ در درک کردن، گفت‌وگو، نوشتن، بیان ایده‌ها و برقراری ارتباط در موقعیت‌های گوناگون.</p>
        </section>

        <div class="ac-story-grid2">
          <section class="ac-story-card">
            <span class="ac-story-index">۰۴</span>
            <h4>فناوری، برای گشودن مسیرهای تازه</h4>
            <p>فناوری زمانی ارزشمند است که بتواند کاری را ممکن کند که پیش از آن دشوارتر، محدودتر یا دست‌نیافتنی‌تر بوده است. ما هوش مصنوعی و ابزارهای نوین را فرصتی برای آموزش تعاملی‌تر، راهنمایی هوشمندتر و مسیری می‌دانیم که بهتر با نیازها و توانایی‌های هر فرد هماهنگ شود.</p>
            <p>اما نگاه ما به فناوری به یک قابلیت یا ابزار خاص محدود نیست. آنچه اهمیت دارد، نقشی است که فناوری می‌تواند در دسترس‌پذیرتر کردن دانش، توسعهٔ مهارت‌ها و ایجاد فرصت‌های یادگیری ایفا کند.</p>
            <p class="ac-story-note">در این مسیر، فناوری وسیله است و رشد انسان هدف.</p>
          </section>

          <section class="ac-story-card">
            <span class="ac-story-index">۰۵</span>
            <h4>چشم‌اندازی که به امروز محدود نمی‌شود</h4>
            <p>فلوئنتیفای با یک مسئلهٔ مشخص آغاز شد: چگونه می‌توان تجربهٔ بهتری برای یادگیری زبان ساخت؟ اما در طول این مسیر، نگاه ما به پرسشی گسترده‌تر رسیده است: چگونه می‌توان زمینه‌ای فراهم کرد که افراد در مراحل مختلف زندگی، فرصت بیشتری برای یادگیری، رشد و کشف توانایی‌های خود داشته باشند؟</p>
            <p>ما فلوئنتیفای را صرفاً یک ابزار آموزشی نمی‌بینیم. آنچه در حال ساختن آن هستیم، نقطهٔ آغاز چشم‌اندازی بلندمدت است؛ چشم‌اندازی که در آن آموزش و فناوری بیش از پیش در کنار هم قرار می‌گیرند و دسترسی به دانش، توسعهٔ مهارت‌ها و حرکت به سوی فرصت‌های تازه، تجربه‌ای پیوسته‌تر و قابل‌دسترس‌تر می‌شود.</p>
            <p class="ac-story-note">این آینده یک‌شبه ساخته نمی‌شود. به زمان، کیفیت، نوآوری و تعهد به نیازهای واقعی انسان‌ها نیاز دارد.</p>
          </section>
        </div>

        <section class="ac-story-card ac-story-roadmap-card">
          <span class="ac-story-index">۰۶</span>
          <h4>مسیر فلوئنتیفای</h4>
          <ol class="ac-roadmap">
            <li><span class="ac-roadmap-dot">۱</span><div><b>یک نگاه تازه</b><p>زبان، دریچه‌ای به دانش، ارتباط و فرصت‌های بزرگ‌تر.</p></div></li>
            <li><span class="ac-roadmap-dot">۲</span><div><b>مسیر شخصی</b><p>یادگیری متناسب با سن، سطح و هدف هر فرد.</p></div></li>
            <li><span class="ac-roadmap-dot">۳</span><div><b>از دانستن تا توانستن</b><p>تبدیل آموخته‌ها به مهارتی که در زندگی واقعی به کار می‌آید.</p></div></li>
            <li><span class="ac-roadmap-dot">۴</span><div><b>فناوری راهگشا</b><p>ابزارهای هوشمند برای یادگیری تعاملی‌تر و راهنمایی دقیق‌تر.</p></div></li>
            <li><span class="ac-roadmap-dot">۵</span><div><b>افق بلندمدت</b><p>یادگیری به بخشی از مسیر رشد فردی و حرفه‌ای تبدیل می‌شود.</p></div></li>
          </ol>
        </section>

        <section class="ac-story-final">
          <span class="ac-story-kicker">داستانی که هنوز ادامه دارد</span>
          <h4>ما داستان فلوئنتیفای را با یک زبان آغاز کردیم</h4>
          <p>فلوئنتیفای هنوز در حال رشد است و ما این مسیر را فرصتی برای یادگیری، بهتر شدن و ساختن می‌دانیم. برای ما، موفقیت فقط در تعداد قابلیت‌ها خلاصه نمی‌شود؛ ارزش واقعی زمانی شکل می‌گیرد که آنچه می‌سازیم، به افراد کمک کند توانایی‌های بیشتری به دست آورند، انتخاب‌های گسترده‌تری داشته باشند و با اطمینان بیشتری به سوی آینده حرکت کنند.</p>
          <blockquote class="ac-story-quote ac-story-final-quote">با این امید که روزی سهمی در ساختن دنیایی داشته باشیم که در آن یادگیری، رشد و فرصت‌های تازه برای افراد بیشتری در دسترس باشد.</blockquote>
          <div class="ac-story-brand">
            <b>Fluentify</b>
            <span>یادگیری برای امروز؛ افق‌هایی فراتر برای فردا.</span>
          </div>
        </section>

        <div class="ac-facts">
          <div class="ac-fact"><span>نسخه</span><b>${esc(appVersion())}</b></div>
          <div class="ac-fact"><span>عضو از</span><b>${joined}</b></div>
          <div class="ac-fact"><span>نسخه</span><b>${experience().kids() ? 'کودکان' : 'بزرگسالان'}</b></div>
          <div class="ac-fact"><span>سطح</span><b>${esc(band || '—')}</b></div>
        </div>
      </div>`;

    const pages: Record<AcDest, string> = {
      goal: acSub(AC_TITLE.goal, planTabs + (planView === 'weekly'
        ? weeklyPage : planView === 'progress' ? progressPage : dailyPage)),
      store: acSub(AC_TITLE.store, '<div id="mkt-root" data-view="' + storeView + '"></div>'),
      general: acSub(AC_TITLE.general, generalPage),
      appearance: acSub(AC_TITLE.appearance, appearancePage),
      notify: acSub(AC_TITLE.notify, notifyPage()),
      invite: acSub(AC_TITLE.invite, invitePage),
      support: acSub(AC_TITLE.support, supportPage),
      about: acSub(AC_TITLE.about, aboutPage),
    };

    const versionCard = versionBlock(account);
    body.innerHTML = acView === 'root'
      ? hero + versionCard + acMenu()
      : (pages[acView] || hero + versionCard + acMenu());

    /* The one back arrow in the market names its real destination: back to
       the section that opened the market, or back to the settings root. */
    if (acView === 'store') {
      const back = body.querySelector('.ac-back[data-ac="back"]');
      if (back) {
        back.setAttribute('aria-label',
          storeBackSet ? 'بازگشت به صفحهٔ قبل' : 'بازگشت به تنظیمات');
      }
    }

    if (loadMemNow) void loadMemory();
    if (loadPrefsNow) void loadPreferences();

    /* بازارچه is the market page: the Premium module owns its contents
       (prices, packs, orders), this panel only gives it the room. */
    const mktRoot = document.getElementById('mkt-root');
    if (mktRoot && window.Premium && window.Premium.paintStore) {
      window.Premium.paintStore(mktRoot, storeView);
    }

    if (experience().kids()) {
      /* The grown-up page is a detour, not a destination: one control at the
         top takes the child straight back to their own page. */
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'lv-btn ghost ac-kidback';
      back.textContent = '← برگشت به صفحهٔ من';
      back.onclick = () => paintAccount({full: false});
      body.prepend(back);
      const h = document.querySelector('#acpanel h3');
      if (h) {
        h.textContent = 'برای بزرگ‌ترها';
      }
    }
    wireGrowth();
    theme().paint();
    if (panel) panel.scrollTop = acView === 'root' ? keep : 0;
  }

  function openSettings() {
    acView = 'root';
    planView = 'daily';
    storeBackSet = false;
    storeBackPanel = null;
    memoryItems = null; memoryLoading = false; memoryError = ''; memoryNotice = '';
    prefData = null; prefLoading = false; prefError = ''; prefNotice = '';
    paintAccount();
  }

  /* بازارچه, from outside the account panel: with no view it lands on the
     two blocks (خرید اشتراک / خرید توکن); a view opens that page directly.
     Before the account panel covers the screen, the section that sent the
     learner here is remembered so Back can return to it. */
  function openStore(view?: string) {
    const prev = panels()?.isOpen() ?? null;
    if (prev !== 'acpanel') {
      storeBackSet = true;
      storeBackPanel = prev;
    }
    acView = 'store';
    storeView = view === 'subscription' || view === 'tokens' ? view : 'root';
    paintAccount();
  }

  function hasStoreReturn(): boolean {
    return storeBackSet;
  }

  /* Back from the market: return to the page that opened it, or false when
     the market was entered from the account menu (the caller then handles
     its own back step). */
  function backFromStore(): boolean {
    if (!storeBackSet) return false;
    const target = storeBackPanel;
    storeBackSet = false;
    storeBackPanel = null;
    acView = 'root';
    storeView = 'root';
    planView = 'daily';
    const p = panels();
    if (!p) { paintAccount(); return true; }
    if (target === 'hpanel') {
      ports.home()?.open?.();
      return true;
    }
    if (!target) {
      p.close();
      ports.home()?.openChat?.();
      return true;
    }
    p.open(target);
    return true;
  }

  /* The two acts a settings page can honestly offer with no server behind
     them: hand the app to someone, and put the account facts on the
     clipboard so a support conversation starts with something to read. */
  function acToast(id: string, text: string) {
    const box = $(id);
    if (!box) return;
    box.hidden = false;
    box.textContent = text;
  }

  async function shareApp() {
    const url = String(location.href).split('#')[0] || String(location.href);
    const title = 'برنامهٔ انگلیسی';
    try {
      if (navigator.share) {
        await navigator.share({title, url});
        return;
      }
      await navigator.clipboard.writeText(url);
      acToast('acsharefb', 'پیوند برنامه رونوشت شد.');
    } catch (e: any) {
      acToast('acsharefb', 'هم‌رسانی انجام نشد؛ پیوند را از نوار نشانی بردار.');
    }
  }

  async function copyDiagnostics() {
    account = read(ACCOUNT, null) || account;
    const lines = [
      'نسخهٔ برنامه: ' + appVersion(),
      'نام کاربری: @' + String(account.user || ''),
      'سطح: ' + (levelBand() || '—'),
      'ذخیره‌سازی: ' + (online() && session && session.server ? 'سرور و همین دستگاه' : 'فقط همین دستگاه'),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      acToast('accopyfb', 'رونوشت شد.');
    } catch (e: any) {
      acToast('accopyfb', 'رونوشت نشد؛ این اطلاعات را دستی بردار.');
    }
  }

  /* ---- changing the password from inside the panel -----------------------
     The same rule set as the gate, a fresh salt, and the current password
     asked for first: an unlocked phone should not be enough to lock its owner
     out of their own account. */
  function passError(pair: any) {
    const box = $('acpasserr');
    if (!box) return;
    box.hidden = !pair;
    box.innerHTML = pair
      ? `<div><bdi dir="rtl" lang="fa">${pair[0]}</bdi></div>` : '';
  }

  async function changePassword() {
    const cur = $('acpass0') ? $('acpass0').value : '';
    const next = $('acpass1') ? $('acpass1').value : '';
    const again = $('acpass2') ? $('acpass2').value : '';
    const stored = read(ACCOUNT, null);
    if (!stored) return;
    passError(null);
    if (online()) {
      const problems = passwordProblems(next, stored.user, stored.name);
      if (!cur) {
        passError(['گذرواژهٔ کنونی را بنویسید.', 'Type the password you are using now.']);
        return;
      }
      if (problems.length) { passError(problems[0]); return; }
      if (next !== again) {
        passError(['دو گذرواژهٔ تازه یکی نیستند.', 'The two new passwords do not match.']);
        return;
      }
      try {
        await cloud().request('/me/password', {method: 'POST',
          body: {current_password: cur, new_password: next}});
        passNotice = 'گذرواژه عوض شد.';
        paintAccount();
        passNotice = '';
      } catch (err: any) {
        passError(cloudPair(err));
      }
      return;
    }
    if (!canHash()) {
      passError(['این مرورگر نمی‌تواند گذرواژه را ذخیره کند؛ چیزی تغییر نکرد.',
                 'This browser cannot hash a password, so nothing was changed.']);
      return;
    }
    if (!cur) {
      passError(['گذرواژهٔ کنونی را بنویسید.', 'Type the password you are using now.']);
      return;
    }
    const digest = await derive(cur, stored.salt, stored.iter || ITER);
    if (digest !== stored.hash) {
      passError(['این گذرواژهٔ کنونی نیست.', 'That is not the current password.']);
      return;
    }
    const problems = passwordProblems(next, stored.user, stored.name);
    if (problems.length) { passError(problems[0]); return; }
    if (next !== again) {
      passError(['دو گذرواژهٔ تازه یکی نیستند.', 'The two new passwords do not match.']);
      return;
    }
    const salt = newSalt();
    const hash = await derive(next, salt, ITER);
    write(ACCOUNT, Object.assign({}, stored, {salt, hash, iter: ITER}));
    account = read(ACCOUNT, null);
    passNotice = 'گذرواژه عوض شد.';
    paintAccount();
    passNotice = '';
  }

  function bind() {
    const overlay = $('auth');
    if (!overlay || overlay.dataset.ready) return;
    overlay.dataset.ready = '1';
    $('authform').addEventListener('submit', submit);
    ['authpass', 'authpass2', 'authuser', 'authname', 'authemail'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('input', paintStrength);
    });
    /* A password is typed, never carried in from a clipboard and never carried
       out: paste, cut, copy, drop and the context menu are all refused on the
       secret fields, and the CSS keeps the text from being swept as well.
       preventDefault() rather than return false, so the listener stays passive
       where the browser allows it. */
    /* Delegated to the document and listened for on the way down, because the
       password fields in the account panel are painted long after this runs: a
       per-field binding made at boot would have left those three fields happy
       to accept a paste. */
    ['paste', 'cut', 'copy', 'drop', 'dragover', 'contextmenu'].forEach((evt: any) =>
      document.addEventListener(evt, (e: any) => {
        const field = e.target && e.target.closest ? e.target.closest('[data-secret]') : null;
        if (field) e.preventDefault();
      }, true));
    const reveal = $('authreveal');
    if (reveal) {
      reveal.addEventListener('click', () => {
        const box = $('authpass');
        const showing = box.type === 'text';
        box.type = showing ? 'password' : 'text';
        reveal.textContent = showing ? 'نمایش' : 'پنهان';
        reveal.setAttribute('aria-pressed', showing ? 'false' : 'true');
        reveal.setAttribute('aria-label', showing ? 'نمایش گذرواژه' : 'پنهان‌کردن گذرواژه');
      });
    }
    /* Recovery is a second face of the same card, so it is bound here rather
       than as a modal of its own. */
    const resetOpen = $('resetopen');
    if (resetOpen) resetOpen.addEventListener('click', () => showReset(true));
    const resetBack = $('resetback');
    if (resetBack) resetBack.addEventListener('click', () => { showReset(false); setTab('signin'); });
    const resetGo = $('resetsubmit');
    if (resetGo) resetGo.addEventListener('click', resetSubmit);
    ['resetpass', 'resetpass2'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('input', paintReset);
    });
    const resetReveal = $('resetreveal');
    if (resetReveal) {
      resetReveal.addEventListener('click', () => {
        const box = $('resetpass');
        const showing = box.type === 'text';
        box.type = showing ? 'password' : 'text';
        resetReveal.textContent = showing ? 'نمایش' : 'پنهان';
        resetReveal.setAttribute('aria-pressed', showing ? 'false' : 'true');
        resetReveal.setAttribute('aria-label', showing ? 'نمایش گذرواژه' : 'پنهان‌کردن گذرواژه');
      });
    }
    all('[data-authtab]').forEach((b) => {
      b.addEventListener('click', () => { if (!b.disabled) setTab(b.dataset.authtab); });
    });
    /* Delegated, because paintAccount() replaces the panel's markup: binding
       the buttons once at boot bound the ones that were about to be thrown
       away, and every action in the account panel was silently dead.

       Delegated to the *document* and filtered by ancestor rather than bound
       to #acbody itself: the kids shell rewrites the panels when the band
       changes, which replaces that node, and a listener on the old one went
       with it - the version switch rendered perfectly and did nothing. The
       guard is the same one the panel used to give for free. */
    {
      const inAccount = (node: any) => !!(node && node.closest && node.closest('#acbody'));
      document.addEventListener('click', (e: any) => {
        if (!inAccount(e.target)) return;
        const accountBody = $('acbody');
        /* .ac-av as well as the attribute: the avatar skin is also written
           onto <html data-avatar="...">, which is an ancestor of every node on
           the page - so the bare attribute selector matched the whole
           document and swallowed every other action in this panel. */
        const face = e.target.closest('.ac-av[data-avatar]');
        if (face) {
          const id = face.dataset.avatar;
          if (id && faces().list[id]) {
            try { localStorage.setItem(faces().key, id); } catch (err: any) { /* private */ }
            faces().choose(id);
            paintAccount();
          }
          return;
        }
        const b = e.target.closest('[data-ac]');
        if (!b) return;
        const act = b.dataset.ac;
        if (act === 'avatar-focus') {
          const pick = accountBody && (accountBody.querySelector('.ac-av.on') || accountBody.querySelector('.ac-av'));
          if (pick) {
            pick.scrollIntoView({block: 'nearest'});
            pick.focus({preventScroll: true});
          }
        }
        else if (act === 'nav') {
          const dest = b.dataset.dest;
          const known: AcDest[] = ['goal', 'store', 'general', 'appearance',
            'notify', 'invite', 'support', 'about'];
          if (dest && known.indexOf(dest as AcDest) >= 0) {
            acView = dest as AcDest;
            storeBackSet = false;
            storeBackPanel = null;
            if (acView === 'store') storeView = 'root';
            if (acView === 'goal') planView = 'daily';
            if (acView === 'general') {
              memoryItems = null; memoryLoading = false; memoryError = ''; memoryNotice = '';
            }
            if (acView === 'notify') {
              prefData = null; prefLoading = false; prefError = ''; prefNotice = '';
            }
            paintAccount();
          }
        }
        else if (act === 'back') {
          if (acView === 'store' && backFromStore()) return;
          acView = 'root'; planView = 'daily'; paintAccount();
        }
        else if (act === 'plan-view') {
          const view = b.dataset.view === 'weekly' ? 'weekly'
            : b.dataset.view === 'progress' ? 'progress' : 'daily';
          if (view !== planView) { planView = view; paintAccount(); }
        }
        else if (act === 'share') { void shareApp(); }
        else if (act === 'copy-diag') { void copyDiagnostics(); }
        else if (act === 'goal-min') {
          const ok = selectGoal(b.dataset.min);
          goalNotice = ok ? 'هدف روزانه ذخیره شد.' : 'این گزینه در دسترس نیست.';
          paintAccount();
          if (ok) window.setTimeout(() => { goalNotice = ''; }, 4000);
        }
        else if (act === 'target') {
          const picked = String(b.dataset.band || '').toUpperCase();
          const cur = ROAD_BANDS.indexOf(String(levelBand() || '').toUpperCase());
          if (ROAD_BANDS.indexOf(picked) > cur) {
            write(ROAD_KEY, picked);
            paintAccount();
          }
        }
        else if (act === 'mem-reload') {
          memoryError = ''; memoryItems = null; memoryLoading = false; memoryNotice = '';
          paintAccount();
        }
        else if (act === 'pref-reload') {
          prefError = ''; prefData = null; prefLoading = false; prefNotice = '';
          paintAccount();
        }
        else if (act === 'mem-save') { void saveMemory('row', b); }
        else if (act === 'mem-delete') { void deleteMemory(b); }
        else if (act === 'mem-add') { void saveMemory('add'); }
        else if (act === 'pref-save') { void savePreferences(); }
        else if (act === 'signout') signOut();
        else if (act === 'open') show('signup', false);
        else if (act === 'age') experience().askAge();
        else if (act === 'band') switchBand(b.dataset.band);
        else if (act === 'calm') { anim().toggle(); paintAccount(); }
        else if (act === 'theme') { theme().apply(b.dataset.themeSet || 'light', true); paintAccount(); }
        else if (act === 'save') {
          const input = $('acname');
          const name = input.value.trim().replace(/\s+/g, ' ');
          if (name.length < 2) { input.focus(); return; }
          account = read(ACCOUNT, null);
          account.name = name;
          write(ACCOUNT, account);
          if (online()) {
            cloud().request('/me', {method: 'PATCH', body: {name}})
              .catch((err) => console.warn('profile name was kept locally:', err && err.code));
          }
          paintAccount();
        }
      });
      /* The password form is replaced on every paint, so its input and submit
         are delegated to the panel rather than bound to the fields. */
      document.addEventListener('input', (e: any) => {
        if (!inAccount(e.target) || !e.target || e.target.id !== 'acpass1') return;
        const acc = read(ACCOUNT, null);
        const res = strength(e.target.value, acc ? acc.user : '', acc ? acc.name : '');
        paintRulesInto('acpassrules', res);
        passError(null);
      });
      document.addEventListener('submit', (e: any) => {
        if (!inAccount(e.target) || !e.target || e.target.id !== 'acpass') return;
        e.preventDefault();
        changePassword();
      });
    }
    /* The session clock is "seven days since you last used it", so use counts:
       a tap, a key, a panel opened, the tab coming back into view. */
    ['pointerdown', 'keydown'].forEach((evt: any) =>
      document.addEventListener(evt, () => touch(false), {passive: true}));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) touch(true); });
    window.addEventListener('pagehide', () => touch(true));
    setInterval(() => {
      if (!session) return;
      if (!isOpen(session, Date.now())) {
        session = null;
        drop(SESSION);
        if ($('auth').hidden) show('signin', true);
      }
    }, 30000);
  }

  function init() {
    bind();
    /* A successful server call is what renews the offline grace boundary; the
       local clock alone can never do it. */
    document.addEventListener('fluentify:net', (e: any) => {
      const live = read(SESSION, null);
      if (live && live.server && e.detail && e.detail.status === 'online') {
        live.verifiedAt = Date.now();
        write(SESSION, live);
        session = live;
      }
    });
    /* Any restart this document asked for has been honoured by the time we
       are here again, so the guard is cleared before it can block a later,
       genuine switch. */
    try { sessionStorage.removeItem('fluentify.switching'); } catch (e: any) { /* private */ }
    account = read(ACCOUNT, null);
    session = read(SESSION, null);
    if (!account) { show('signup', false); return; }
    if (!isOpen(session, Date.now())) { show('signin', !!session); return; }
    hide();
    touch(true);
    /* The band is applied here, before the loader lifts: an adult sees the
       page they have always seen, a child sees the kids layer, and an account
       from before the age question is asked once. */
    experience().sync();
  }


  return {
    init, touch, paintAccount, signOut, openSettings, openStore,
    hasStoreReturn, backFromStore,
    cover,
    sessionLeft, isOpen, validate, strength, MIN_PASS,
    emailProblem, ruleCheck, RULES, SPECIAL,
    passwordProblems,
    profile: () => read(ACCOUNT, null),
    signedIn: () => isOpen(read(SESSION, null), Date.now()),
  };
}
