/* ---- mounting the account section into the page --------------------------
 * The sign-in gate, the account panel, the kids/adults band switch and the
 * certificate sheet. Their markup, ids, classes, CSS and storage keys are
 * unchanged; the Python blocks are gone.
 *
 * The page still reaches them through the old bridges, installed here exactly
 * once: window.Auth (the gate's session clock and every account screen),
 * window.Experience (the band the page's own modules read) and window.Cert
 * (the level report's sheet).
 *
 * Auth and Experience are each other's door - the gate asks the band, the band
 * asks the gate to repaint - so they are built against one mutable slot rather
 * than one another.
 */
import { createAuth } from './Auth';
import { createCert } from './Cert';
import { createExperience } from './Experience';
import type {
  AndroidPrintPort,
  AnimPort,
  AuthApi,
  CloudPort,
  ExperienceApi,
  FacePort,
  HomePort,
  KidsPort,
  PanelPort,
  SpeechPort,
  StudyPort,
  ThemePort,
} from './types';
import type { CertApi } from './types';

export type { AuthApi, CertApi, ExperienceApi };

/** The page's own modules, resolved lazily: the bundle mounts while the page
 *  is still defining them. */
export interface AccountPorts {
  cloud(): CloudPort;
  kids(): KidsPort;
  home(): HomePort | undefined;
  faces(): FacePort;
  study(): StudyPort;
  speech(): SpeechPort | undefined;
  anim(): AnimPort;
  theme(): ThemePort;
  androidPrint(): AndroidPrintPort | undefined;
  panels?(): PanelPort;
}

export interface AccountSectionApi {
  auth: AuthApi;
  experience: ExperienceApi;
  cert: CertApi;
}

export function mountAccount(win: Window, ports: AccountPorts): AccountSectionApi {
  let auth: AuthApi | null = null;
  const experience = createExperience({
    auth: () => auth as AuthApi,
    kids: () => ports.kids(),
  });
  auth = createAuth({
    cloud: () => ports.cloud(),
    experience: () => experience,
    kids: () => ports.kids(),
    home: () => ports.home(),
    faces: () => ports.faces(),
    study: () => ports.study(),
    speech: () => ports.speech(),
    anim: () => ports.anim(),
    theme: () => ports.theme(),
    panels: () => ports.panels?.(),
  });
  const cert = createCert({ androidPrint: () => ports.androidPrint() });

  const w = win as unknown as {
    Auth?: AuthApi;
    Experience?: ExperienceApi;
    Cert?: CertApi;
  };
  w.Auth = auth;
  w.Experience = experience;
  w.Cert = cert;

  cert.bind();
  auth.init();
  return { auth, experience, cert };
}
