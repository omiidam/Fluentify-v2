'use strict';

/* Dependency-free validator for the Fluentify AI Knowledge Base (Phase 1).
   Run: node fluentify-ai/validate.js */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const KNOWLEDGE = path.join(ROOT, 'knowledge');
const MANIFEST = path.join(KNOWLEDGE, 'manifest.json');
const STATUSES = new Set(['IMPLEMENTED', 'PARTIALLY_IMPLEMENTED', 'PLANNED', 'DISABLED', 'UNKNOWN']);
const REQUIRED_CORE = [
  'app-overview.md',
  'application-architecture.md',
  'user-categories.md',
  'navigation.md',
  'terminology.md',
];
const REQUIRED_FEATURE_FIELDS = [
  'feature_id', 'name', 'category', 'description', 'target_users', 'implementation_status',
  'availability', 'navigation_path', 'capabilities', 'user_inputs', 'outputs',
  'related_features', 'limitations', 'source_files',
];
const FEATURE_SECTIONS = [
  'Overview', 'Purpose', 'Target Users', 'Navigation', 'How It Works',
  'Available Capabilities', 'User Inputs', 'Outputs', 'Access Requirements',
  'Related Features', 'Limitations', 'Implementation Status', 'Source References',
];

const errors = [];
const warnings = [];
const rel = (p) => path.relative(process.cwd(), p) || p;
const fail = (msg) => errors.push(msg);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function readJson(file) {
  try {
    return { value: JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch (err) {
    fail(`Invalid JSON in ${rel(file)}: ${err.message}`);
    return { value: null };
  }
}

function readFeatureMeta(file) {
  const text = fs.readFileSync(file, 'utf8');
  const match = text.match(/```json\s*\n([\s\S]*?)\n```/);
  if (!match) return { meta: null, text };
  try {
    const parsed = JSON.parse(match[1]);
    if (parsed && typeof parsed === 'object' && parsed.feature_id) return { meta: parsed, text };
    return { meta: null, text };
  } catch (err) {
    fail(`Invalid feature metadata JSON in ${rel(file)}: ${err.message}`);
    return { meta: null, text };
  }
}

function isStringArray(value) {
  return Array.isArray(value) && value.length > 0 && value.every((x) => typeof x === 'string' && x.trim());
}

function validateFeatureMeta(meta, file) {
  for (const field of REQUIRED_FEATURE_FIELDS) {
    if (!(field in meta)) fail(`${rel(file)}: metadata is missing "${field}"`);
  }
  for (const field of ['feature_id', 'name', 'category', 'description']) {
    if (typeof meta[field] !== 'string' || !meta[field].trim()) fail(`${rel(file)}: "${field}" must be a non-empty string`);
  }
  if (meta.feature_id && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(meta.feature_id)) {
    fail(`${rel(file)}: feature_id "${meta.feature_id}" must be lower-case words with hyphens`);
  }
  if (!isStringArray(meta.target_users)) fail(`${rel(file)}: target_users must be a non-empty string array`);
  if (!STATUSES.has(meta.implementation_status)) {
    fail(`${rel(file)}: implementation_status "${meta.implementation_status}" is not a allowed status`);
  }
  const av = meta.availability;
  if (!av || typeof av !== 'object' || typeof av.free !== 'boolean' || typeof av.premium !== 'boolean') {
    fail(`${rel(file)}: availability must contain boolean free and premium`);
  }
  for (const field of ['navigation_path', 'capabilities', 'user_inputs', 'outputs', 'related_features', 'limitations', 'source_files']) {
    if (!Array.isArray(meta[field]) || !meta[field].every((x) => typeof x === 'string' && x.trim())) {
      fail(`${rel(file)}: "${field}" must be an array of non-empty strings`);
    }
  }
  if (Array.isArray(meta.source_files)) {
    for (const src of meta.source_files) {
      if (src.includes('://')) continue;
      const target = path.join(ROOT, '..', src.replace(/^\.\//, ''));
      if (!fs.existsSync(target)) fail(`${rel(file)}: source file does not exist: ${src}`);
    }
  }
  if (meta.implementation_status === 'PLANNED' || meta.implementation_status === 'DISABLED' || meta.implementation_status === 'UNKNOWN') {
    warnings.push(`${rel(file)}: status is ${meta.implementation_status}; verify it is intentional`);
  }
}

/* 1. JSON syntax for every JSON file in the Knowledge Base. */
const jsonFiles = walk(ROOT).filter((f) => f.endsWith('.json'));
for (const file of jsonFiles) readJson(file);

/* 2. Manifest and paths. */
let manifest = null;
if (!fs.existsSync(MANIFEST)) {
  fail(`Missing manifest: ${rel(MANIFEST)}`);
} else {
  manifest = readJson(MANIFEST).value;
}
const docIds = new Set();
const docPaths = new Set();
const manifestPaths = new Set();
if (manifest) {
  for (const field of ['name', 'version', 'last_updated', 'documents']) {
    if (!(field in manifest)) fail(`manifest.json: missing "${field}"`);
  }
  if (!Array.isArray(manifest.documents) || manifest.documents.length === 0) {
    fail('manifest.json: documents must be a non-empty array');
  } else {
    manifest.documents.forEach((doc, i) => {
      const where = `manifest.json documents[${i}]${doc && doc.id ? ` (${doc.id})` : ''}`;
      for (const field of ['id', 'path', 'category', 'related_feature_ids', 'implementation_status', 'last_updated', 'version']) {
        if (!(field in doc)) fail(`${where}: missing "${field}"`);
      }
      if (doc.id) {
        if (docIds.has(doc.id)) fail(`${where}: duplicate document id "${doc.id}"`);
        docIds.add(doc.id);
      }
      if (doc.path) {
        if (docPaths.has(doc.path)) fail(`${where}: duplicate document path "${doc.path}"`);
        docPaths.add(doc.path);
        const target = path.join(ROOT, doc.path);
        if (!fs.existsSync(target)) fail(`${where}: path does not exist: ${doc.path}`);
        else manifestPaths.add(path.resolve(target));
      }
      if (doc.implementation_status !== null && !STATUSES.has(doc.implementation_status)) {
        fail(`${where}: invalid implementation_status "${doc.implementation_status}"`);
      }
      if (!Array.isArray(doc.related_feature_ids)) fail(`${where}: related_feature_ids must be an array`);
      if (!doc.last_updated) fail(`${where}: last_updated is required`);
      if (!doc.version) fail(`${where}: version is required`);
    });
  }
}

/* 3. Feature docs: required sections, metadata schema, duplicate IDs, non-empty bodies. */
const featureDir = path.join(KNOWLEDGE, 'features');
const featureFiles = fs.existsSync(featureDir) ? fs.readdirSync(featureDir).filter((f) => f.endsWith('.md')).map((f) => path.join(featureDir, f)) : [];
const metaByFile = new Map();
const featureIds = new Map();
for (const file of featureFiles) {
  const { meta, text } = readFeatureMeta(file);
  if (!meta) {
    fail(`${rel(file)}: feature document has no feature metadata block`);
    continue;
  }
  metaByFile.set(path.resolve(file), meta);
  if (featureIds.has(meta.feature_id)) fail(`Duplicate feature_id "${meta.feature_id}" in ${rel(file)} and ${rel(featureIds.get(meta.feature_id))}`);
  else featureIds.set(meta.feature_id, file);
  validateFeatureMeta(meta, file);
  for (const section of FEATURE_SECTIONS) {
    if (!new RegExp(`^## \\d+\\. ${section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm').test(text)) {
      fail(`${rel(file)}: missing required section "${section}"`);
    }
  }
  const body = text.replace(/```json[\s\S]*?```/, '').trim();
  if (body.length < 800) fail(`${rel(file)}: feature document is too short or looks like a placeholder (${body.length} chars)`);
  if (/\b(TODO|TBD|FIXME|placeholder text)\b/i.test(body)) fail(`${rel(file)}: contains placeholder/TODO text`);
}

/* 4. Any metadata block anywhere (including learning/user/ai docs) must satisfy the schema. */
for (const file of walk(KNOWLEDGE).filter((f) => f.endsWith('.md'))) {
  const { meta } = readFeatureMeta(file);
  if (!meta) continue;
  const resolved = path.resolve(file);
  if (metaByFile.has(resolved)) continue;
  if (featureIds.has(meta.feature_id)) fail(`Duplicate feature_id "${meta.feature_id}" in ${rel(file)} and ${rel(featureIds.get(meta.feature_id))}`);
  else featureIds.set(meta.feature_id, file);
  validateFeatureMeta(meta, file);
  if (!/##\s*(\d+\.\s*)?Implementation Status/.test(fs.readFileSync(file, 'utf8'))) fail(`${rel(file)}: feature metadata is present but no "Implementation Status" section`);
}

/* 5. Manifest consistency: feature status match, related IDs valid, all feature docs indexed. */
if (manifest && Array.isArray(manifest.documents)) {
  for (const doc of manifest.documents) {
    if (Array.isArray(doc.related_feature_ids)) {
      for (const id of doc.related_feature_ids) {
        if (!featureIds.has(id)) fail(`manifest.json (${doc.id}): related feature id "${id}" does not match any feature metadata`);
      }
    }
    const target = path.resolve(path.join(ROOT, doc.path || ''));
    const meta = metaByFile.get(target);
    if (meta && doc.implementation_status !== meta.implementation_status) {
      fail(`manifest.json (${doc.id}): implementation_status "${doc.implementation_status}" does not match metadata "${meta.implementation_status}"`);
    }
  }
  for (const file of featureFiles) {
    if (!manifestPaths.has(path.resolve(file))) fail(`Feature document is missing from manifest: ${rel(file)}`);
  }
}

/* 6. Required core files, FAQ, system prompt. */
for (const name of REQUIRED_CORE) {
  const file = path.join(KNOWLEDGE, 'core', name);
  if (!fs.existsSync(file)) fail(`Missing required core document: knowledge/core/${name}`);
  else if (fs.readFileSync(file, 'utf8').trim().length < 200) fail(`Core document is too short: knowledge/core/${name}`);
}
const promptFile = path.join(ROOT, 'agent', 'system-prompt.md');
if (!fs.existsSync(promptFile)) fail('Missing agent/system-prompt.md');
else {
  const prompt = fs.readFileSync(promptFile, 'utf8');
  for (const word of ['Identity', 'Responsibilities', 'Knowledge Grounding', 'User Communication', 'Safety and Reliability']) {
    if (!prompt.includes(word)) fail(`agent/system-prompt.md: missing required section "${word}"`);
  }
}
const faqFile = path.join(KNOWLEDGE, 'faq', 'frequently-asked-questions.md');
if (!fs.existsSync(faqFile)) fail('Missing FAQ document');
const navFile = path.join(KNOWLEDGE, 'core', 'navigation.md');
if (fs.existsSync(navFile)) {
  const nav = fs.readFileSync(navFile, 'utf8');
  for (const [id, label] of [['vtoggle', 'Vocabulary'], ['lvltoggle', 'Level'], ['actoggle', 'Account'], ['hometoggle', 'Home']]) {
    if (!nav.includes(id)) fail(`knowledge/core/navigation.md: missing ${label} navigation entry (${id})`);
  }
}

/* 7. Internal markdown links. */
for (const file of walk(ROOT).filter((f) => f.endsWith('.md'))) {
  const text = fs.readFileSync(file, 'utf8');
  const links = text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g);
  for (const match of links) {
    const href = match[1];
    if (/^(https?:|mailto:|#)/.test(href)) continue;
    const target = href.startsWith('/')
      ? path.join(ROOT, href.slice(1))
      : path.resolve(path.dirname(file), href.split('#')[0]);
    if (href.split('#')[0] && !fs.existsSync(target)) fail(`${rel(file)}: broken internal link "${href}"`);
  }
}

/* 8. All knowledge markdown indexed by manifest (except manifest itself/README). */
if (manifest && Array.isArray(manifest.documents)) {
  const mdFiles = walk(KNOWLEDGE).filter((f) => f.endsWith('.md'));
  for (const file of mdFiles) {
    if (!manifestPaths.has(path.resolve(file))) fail(`Knowledge document is not indexed in manifest.json: ${rel(file)}`);
  }
}

/* Report. */
const featureStatusCounts = {};
for (const [, file] of featureIds) {
  const { meta } = readFeatureMeta(file);
  if (meta && STATUSES.has(meta.implementation_status)) {
    featureStatusCounts[meta.implementation_status] = (featureStatusCounts[meta.implementation_status] || 0) + 1;
  }
}
console.log(`Fluentify AI Knowledge Base validation`);
console.log(`Manifest documents: ${manifest && Array.isArray(manifest.documents) ? manifest.documents.length : 0}`);
console.log(`Feature documents: ${featureFiles.length}`);
console.log(`Feature metadata records: ${featureIds.size}`);
console.log(`Status counts: ${JSON.stringify(featureStatusCounts)}`);
if (warnings.length) {
  console.log(`Warnings (${warnings.length}):`);
  for (const w of warnings) console.log(`  - ${w}`);
}
if (errors.length) {
  console.error(`Validation failed with ${errors.length} error(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('Validation passed: all checks are green.');
