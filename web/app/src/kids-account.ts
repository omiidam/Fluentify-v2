/* Account section for the kids band: sign-in gate, session, band switch and
   the certificate sheet. It mounts the same TypeScript modules as the adult
   app, but without the adult review, vocabulary, grammar, reading or home
   sections. Built as a classic script with --format=iife, like adults.js. */

import { mountAccount } from './account/mount';

const ports = (window as unknown as {
  FluentifyPorts?: { account?: import('./account/mount').AccountPorts };
}).FluentifyPorts?.account;

if (ports) mountAccount(window, ports);
