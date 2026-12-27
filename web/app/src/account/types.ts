/* The shapes the account section reads.
 *
 * The gate, the account record, the session, the band switch and the
 * certificate are the page's own modules in Python today; they move here
 * whole. What this file declares is the record they store (unchanged, so a
 * device that signed in yesterday reads back exactly), and the doors to the
 * rest of the page: the network client, the kids layer, the Home sheet that
 * must step behind the gate, and the Android print bridge.
 */

export interface AccountRecord {
  name: string;
  user: string;
  email?: string;
  age?: number | null;
  band?: 'kids' | 'adults';
  salt?: string;
  hash?: string;
  iter?: number;
  at?: string;
  id?: string;
  verified?: boolean;
}

export interface SessionRecord {
  at: number;
  seen: number;
  user: string;
  server?: boolean;
  verifiedAt?: number;
}

export type Band = 'kids' | 'adults' | '';

export interface StrengthResult {
  score: number;
  label: string;
  labelFa: string;
  ok: boolean;
  weak: boolean;
  rules: Record<string, boolean>;
}

/** The certificate's data, as the level report builds it. */
export interface CertificateData {
  name: string;
  band: string;
  label: string;
  labelFa?: string;
  can: string;
  at?: string;
}

/* ---- the page's own modules, reached through the mount ---------------- */

export interface CloudPort {
  enabled?: boolean;
  CFG?: { graceDays?: number };
  request(path: string, options: {
    method?: string;
    auth?: boolean;
    body?: unknown;
  }): Promise<any>;
  login(user: string, pass: string): Promise<any>;
  register(data: Record<string, unknown>): Promise<any>;
  logout(): void;
  syncNow?(): Promise<unknown>;
}

export interface KidsPort {
  enable(): void;
  repaint(): void;
  off(): void;
  land(): void;
  me(): void;
}

export interface HomePort {
  behindGate?(on: boolean): void;
  open?(): void;
  openChat?(): void;
}

/** The panel switcher, as much of it as the account panel needs. */
export interface PanelPort {
  isOpen(): string | null;
  open(id: string): void;
  close(): void;
}

export interface AndroidPrintPort {
  print(): void;
}

export interface ExperienceApi {
  cleanAge(value: unknown): number | null;
  bandFor(age: number | null | undefined): Band;
  current(): Band;
  kids(): boolean;
  adults(): boolean;
  missing(): boolean;
  saveAge(age: number | null): Band;
  setBand(next: string): Band;
  paint(): Band;
  restart(): void;
  sync(): Band | 'ask' | '';
  askAge(): boolean;
  submitAge(): Band;
  onSignedIn(): void;
  tier(): string;
  tierOf(age: unknown): string;
  kidsUnder(): number;
  min: number;
  max: number;
  tiers: { young: number; older: number };
}

export interface AuthApi {
  init(): void;
  touch(force?: boolean): void;
  paintAccount(opts?: { full?: boolean }): void;
  /** Back to the settings root: every open of the panel starts there. */
  openSettings(): void;
  /** بازارچه: no view lands on its two blocks, a view opens that page. */
  openStore(view?: string): void;
  /** True when the market was opened from another page and Back can return there. */
  hasStoreReturn(): boolean;
  /** Return to the page that opened the market, or false when there is none. */
  backFromStore(): boolean;
  signOut(): void;
  /** Draws the band-switch cover (opaque, first frame) and returns true when
      it drew one. Experience reload paths use it so the new room is never
      painted bare before the reload. */
  cover(band: string): boolean;
  sessionLeft(st: SessionRecord | null, now: number): number;
  isOpen(st: SessionRecord | null, now: number): boolean;
  validate(fields: Record<string, unknown>, hasAccount: boolean): any;
  strength(pass: string, user: string, name: string): StrengthResult;
  MIN_PASS: number;
  emailProblem(email: unknown): any;
  ruleCheck(pass: string): Record<string, boolean>;
  RULES: [string, string][];
  SPECIAL: string;
  passwordProblems(pass: string, user: string, name: string): any;
  profile(): AccountRecord | null;
  signedIn(): boolean;
}

export interface FacePort {
  /** The avatar picker's own map, key and painter, all from the page. */
  list: Record<string, { en: string; fa: string }>;
  key: string;
  current(): string;
  svg(id: string): string;
  choose(id: string): void;
}

export interface StudyPort {
  stats(): {
    total: number;
    today: number;
    streak: number;
    activeDays: number;
    best: number;
    week: { day: number; sec: number }[];
  };
  /** The last `count` days (default 90), oldest first, in seconds. */
  history?(count?: number): { date: string; sec: number }[];
}

export interface SpeechPort {
  stop(): void;
}

export interface ThemePort {
  paint(): void;
  current(): string;
  apply(name: string, remember: boolean): string;
}

export interface AnimPort {
  calm(): boolean;
  toggle(): void;
}

export interface AuthPorts {
  cloud(): CloudPort;
  experience(): ExperienceApi;
  kids(): KidsPort;
  home(): HomePort | undefined;
  faces(): FacePort;
  study(): StudyPort;
  speech(): SpeechPort | undefined;
  anim(): AnimPort;
  theme(): ThemePort;
  panels?(): PanelPort | undefined;
}

export interface ExperiencePorts {
  auth(): AuthApi;
  kids(): KidsPort;
}

export interface CertApi {
  open(data: CertificateData): void;
  close(): void;
  pdf(): void;
  bind(): void;
  render(data: CertificateData): string;
  ident(data: CertificateData): string;
  serial(data: CertificateData): string;
}
