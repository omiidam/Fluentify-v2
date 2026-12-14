'use strict';

/* The learner page: the same frontend files the Python server inlined.
   Nothing here is a redesign - the template is the original HTML with the
   same eight placeholders filled from the same source files. */

const fs = require('fs');
const path = require('path');
const config = require('./config');

const VIEWS = path.join(__dirname, 'views');
const template = fs.readFileSync(path.join(VIEWS, 'page.html'), 'utf8');
const adminTemplate = fs.readFileSync(path.join(VIEWS, 'admin.html'), 'utf8');

const readAsset = (rel, fallback) => {
  try {
    return fs.readFileSync(path.join(config.ROOT, rel), 'utf8');
  } catch (e) {
    return fallback;
  }
};

const stt = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(config.ROOT, 'stt.json'), 'utf8'));
  } catch (e) {
    return { enabled: false, language: { default: 'en-GB' }, web: {}, cli: {} };
  }
};

const cloudJs = () => readAsset('web/cloud/cloud.js',
  'window.Cloud = {enabled:false, start(){}, cached(){return null;}, content:{cached(){return Promise.resolve(null);}, check(){return Promise.resolve({});}}};\n');
const adultsJs = () => readAsset('web/app/adults.js', '/* web/app/adults.js is missing */\n');
const homeCss = () => readAsset('web/home.css', '/* web/home.css is missing */\n');
const bootJs = () => readAsset('web/boot/boot.js',
  "const Boot={say(){},step(){},ready(){},hide(){}};const _b=document.getElementById('boot');if(_b)_b.classList.add('gone');\n");
const bootCss = () => readAsset('web/boot/boot.css', '/* web/boot/boot.css is missing */\n');
const bootMarkup = () => readAsset('web/boot/boot.html',
  '<div class="boot" id="boot" role="status" aria-live="polite" aria-label="Loading Fluentify"></div>');

function renderPage(platform = 'web', apiBase = '') {
  const cloud = {
    enabled: true,
    apiBase: String(apiBase || '').replace(/\/+$/, ''),
    version: config.APP_VERSION,
    platform: platform === 'android' ? 'android' : 'web',
    environment: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    graceDays: 14,
  };
  return template
    .replace('/*__STT_CONFIG__*/', `window.STT_CONFIG = ${JSON.stringify(stt())};`)
    .replace('/*__CLOUD_CONFIG__*/', `window.CLOUD_CONFIG = ${JSON.stringify(cloud)};`)
    .replace('/*__CLOUD_JS__*/', () => cloudJs())
    .replace('/*__ADULTS_UI__*/', () => adultsJs())
    .replace('/*__BOOT__*/', () => bootJs())
    .replace('/*__HOME_CSS__*/', () => homeCss())
    .replace('/*__BOOT_CSS__*/', () => bootCss())
    .replace('<!--__BOOT_MARKUP__-->', () => bootMarkup());
}

module.exports = { renderPage, adminTemplate };
