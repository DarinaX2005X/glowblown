// Checks the built package the way Reddit and the judges will meet it: devvit.json wired to real
// routes, entry files present, inline view light and free of three.js, no external assets,
// server bundle in CommonJS. Run after `vite build`. Exports audit(root) -> list of problems.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import Ajv2020 from 'ajv/dist/2020.js';

/** gzip budgets in KB. Inline must load in < 1 s on a phone (Devvit inline requirement). */
export const BUDGET = { inlineKb: 110, expandedKb: 450, clientTotalMb: 6, serverMb: 4 };

const THREE_MARKER = /isWebGLRenderer|WebGLRenderer/;

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function gzKb(text) {
  return zlib.gzipSync(Buffer.from(text)).length / 1024;
}

function htmlAssets(html) {
  const scripts = [...html.matchAll(/<script[^>]*src="\/?([^"]+)"/g)].map((m) => m[1]);
  const preloads = [...html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="\/?([^"]+)"/g)].map((m) => m[1]);
  const css = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="\/?([^"]+)"/g)].map((m) => m[1]);
  return { js: [...scripts, ...preloads], css };
}

function staticImports(code) {
  return [...code.matchAll(/(?:\bimport|\bexport)\s*(?:[\w$*{},\s]*?\bfrom\s*)?["'`]\.\/([^"'`]+)["'`]/g)].map((m) => m[1]);
}

function dynamicImports(code) {
  return [...code.matchAll(/\bimport\(\s*["'`]\.\/([^"'`]+)["'`]\s*\)/g)].map((m) => m[1]);
}

/** Follows imports from the entry files. withDynamic adds lazily loaded chunks. */
function graph(dir, entries, withDynamic) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const f = queue.shift();
    if (seen.has(f)) continue;
    const file = path.join(dir, f);
    if (!fs.existsSync(file)) continue;
    seen.add(f);
    const code = read(file);
    queue.push(...staticImports(code));
    if (withDynamic) queue.push(...dynamicImports(code));
  }
  return [...seen];
}

function routesIn(source, router) {
  const re = new RegExp(`${router}\\.(?:get|post)\\(\\s*'([^']+)'`, 'g');
  return [...source.matchAll(re)].map((m) => m[1]);
}

export function audit(root) {
  const problems = [];
  const notes = [];
  const fail = (msg) => problems.push(msg);

  // devvit.json
  let config;
  try {
    config = JSON.parse(read(path.join(root, 'devvit.json')));
  } catch (e) {
    return { problems: [`devvit.json is not valid JSON: ${e.message}`], notes };
  }
  // Validate against the schema shipped with the installed Devvit version (offline, version-matched).
  const schemaDir = path.join(root, 'node_modules/@devvit/shared-types/schemas');
  const schemaFile = path.join(schemaDir, 'config-file.v1.json');
  if (fs.existsSync(schemaFile)) {
    const ajv = new Ajv2020({ strict: false, allErrors: true, logger: false });
    ajv.addFormat('https-url', /^https:\/\//);
    const products = path.join(schemaDir, 'products.json');
    if (fs.existsSync(products)) ajv.addSchema(JSON.parse(read(products)), 'https://developers.reddit.com/schema/products.json');
    const validate = ajv.compile(JSON.parse(read(schemaFile)));
    if (!validate(config)) {
      for (const e of validate.errors ?? []) fail(`devvit.json ${e.instancePath || '/'} ${e.message}`);
    }
  } else {
    notes.push('devvit.json schema not found in node_modules; schema validation skipped');
  }
  if (!/^[a-z][a-z0-9-]{2,19}$/.test(config.name ?? '')) fail(`devvit.json name "${config.name}" must be 3-20 chars, a-z 0-9 -`);
  const clientDir = path.join(root, 'dist/client');
  const entries = config.post?.entrypoints ?? {};
  if (!entries.default) fail('devvit.json has no default entrypoint');
  if (entries.default && entries.default.inline !== true) fail('default entrypoint must be inline: true');
  for (const [name, ep] of Object.entries(entries)) {
    if (!fs.existsSync(path.join(clientDir, ep.entry))) fail(`entrypoint ${name}: dist/client/${ep.entry} was not built`);
  }
  const serverFile = path.join(root, config.server?.dir ?? 'dist/server', config.server?.entry ?? 'index.cjs');
  if (!fs.existsSync(serverFile)) fail(`server bundle ${path.relative(root, serverFile)} missing`);

  // Every /internal endpoint in devvit.json has a route, and every route is declared.
  const internalSrc = read(path.join(root, 'src/server/routes/internal.ts'));
  const routes = new Set(routesIn(internalSrc, 'internal').map((r) => `/internal${r}`));
  const declared = new Set([
    ...(config.menu?.items ?? []).map((i) => i.endpoint),
    ...Object.values(config.forms ?? {}),
    ...Object.values(config.triggers ?? {}),
    ...Object.values(config.scheduler?.tasks ?? {}).map((t) => (typeof t === 'string' ? t : t.endpoint)),
  ]);
  for (const ep of declared) if (!routes.has(ep)) fail(`devvit.json endpoint ${ep} has no route in src/server/routes/internal.ts`);
  for (const r of routes) if (!declared.has(r)) fail(`route ${r} is not declared in devvit.json (Reddit will never call it)`);
  for (const m of internalSrc.matchAll(/showForm:\s*\{\s*name:\s*'(\w+)'/g)) {
    if (!(m[1] in (config.forms ?? {}))) fail(`form "${m[1]}" is shown but not declared in devvit.json forms`);
  }
  const apiSrc = read(path.join(root, 'src/server/routes/api.ts'));
  for (const r of routesIn(apiSrc, 'api')) if (!r.startsWith('/')) fail(`api route ${r} must start with /`);

  // Client bundles.
  if (fs.existsSync(clientDir)) {
    const inlineHtmlName = entries.default?.entry;
    for (const [name, ep] of Object.entries(entries)) {
      const htmlFile = path.join(clientDir, ep.entry);
      if (!fs.existsSync(htmlFile)) continue;
      const html = read(htmlFile);
      if (/(src|href)="https?:\/\//.test(html)) fail(`${ep.entry} loads an external URL (client CSP allows only its own origin)`);
      if (/<script(?![^>]*\bsrc=)[^>]*>\s*\S/.test(html)) fail(`${ep.entry} has an inline <script> (not allowed in Devvit web views)`);
      const { js, css } = htmlAssets(html);
      const isInline = ep.entry === inlineHtmlName;
      const files = graph(clientDir, js, !isInline);
      const kb =
        files.reduce((s, f) => s + gzKb(read(path.join(clientDir, f))), 0) +
        css.reduce((s, f) => s + (fs.existsSync(path.join(clientDir, f)) ? gzKb(read(path.join(clientDir, f))) : 0), 0);
      notes.push(`${name} (${ep.entry}): ${files.length} js files, ${kb.toFixed(1)} KB gzip${isInline ? ' (static only)' : ' (incl. lazy)'}`);
      if (isInline) {
        if (kb > BUDGET.inlineKb) fail(`inline view ${kb.toFixed(1)} KB gzip > ${BUDGET.inlineKb} KB budget`);
        for (const f of files) {
          if (THREE_MARKER.test(read(path.join(clientDir, f)))) fail(`inline view statically loads three.js (${f}); keep WebGL in the expanded view`);
        }
      } else if (kb > BUDGET.expandedKb) {
        fail(`${name} view ${kb.toFixed(1)} KB gzip > ${BUDGET.expandedKb} KB budget`);
      }
    }
    let total = 0;
    for (const f of fs.readdirSync(clientDir, { recursive: true })) {
      const file = path.join(clientDir, String(f));
      if (!fs.statSync(file).isFile()) continue;
      total += fs.statSync(file).size;
      if (/snoo/i.test(String(f))) fail(`dist/client/${f}: Reddit mascot assets are not allowed`);
      if (/\.css$/.test(String(f)) && /url\(\s*["']?https?:/.test(read(file))) fail(`${f} loads an external URL in CSS`);
      if (/\.(js|css|html)$/.test(String(f)) && /fonts\.(googleapis|gstatic)\.com/.test(read(file))) fail(`${f} references Google Fonts; bundle fonts in public/fonts`);
    }
    notes.push(`dist/client total ${(total / 1024 / 1024).toFixed(2)} MB`);
    if (total > BUDGET.clientTotalMb * 1024 * 1024) fail(`dist/client is ${(total / 1024 / 1024).toFixed(1)} MB > ${BUDGET.clientTotalMb} MB`);
  }

  // Server bundle.
  if (fs.existsSync(serverFile)) {
    const code = read(serverFile);
    const mb = code.length / 1024 / 1024;
    notes.push(`server ${path.basename(serverFile)} ${mb.toFixed(2)} MB`);
    if (/^\s*import\s[\w{*]/m.test(code.slice(0, 2000))) fail('server bundle is ESM; Devvit needs CommonJS');
    if (mb > BUDGET.serverMb) fail(`server bundle ${mb.toFixed(1)} MB > ${BUDGET.serverMb} MB`);
    if (THREE_MARKER.test(code)) fail('server bundle contains three.js');
  }

  return { problems, notes };
}
