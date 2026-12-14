'use strict';

/* One place for the settings the server and the Android build share. */

const path = require('path');

const ROOT = path.join(__dirname, '..');

module.exports = {
  ROOT,
  PORT: Number(process.env.FLUENTIFY_PORT || 8765),
  HOST: process.env.FLUENTIFY_HOST || '0.0.0.0',
  DB_PATH: process.env.FLUENTIFY_DB || path.join(ROOT, 'data', 'fluentify.db'),
  APP_VERSION: process.env.FLUENTIFY_APP_VERSION || '1.0.0',
  // The hardcoded sign-in key. Use username "keyuser" and the key as the password.
  SIGNIN_KEY: process.env.FLUENTIFY_SIGNIN_KEY || 'Sunrise@4821',
  USER_COOKIE: 'fluentify_refresh',
  ADMIN_COOKIE: 'fluentify_admin',
  ACCESS_TTL: 60 * 60,             // 1 hour
  REFRESH_TTL: 30 * 24 * 60 * 60,  // 30 days
  DEFAULT_USER: {
    id: 'u_default_learner',
    username: 'learner',
    email: 'learner@fluentify.app',
    name: 'Default Learner',
    age: 24,
    password: 'Goldfinch@4821',
    plan: 'premium',
  },
  DEFAULT_ADMIN: {
    id: 'a_default_admin',
    email: 'admin@fluentify.app',
    name: 'Default Admin',
    password: 'Control@4821',
    role: 'owner',
  },
};
