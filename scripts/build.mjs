/**
 * Zero-dependency production asset minifier & bundle syntax verifier.
 * Produces css/app.min.css and js/*.min.js for fast zero-build static deployment.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const assetHashes = {};

function shortHash(content) {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 8);
}

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>+~])\s*/g, '$1')
    .replace(/;}/g, '}')
    .replace(/\band\(/g, 'and (')
    .trim();
}

/**
 * State-machine JS comment/whitespace stripper preserving strings, template literals, and regex literals.
 */
function minifyJs(code) {
  let out = '';
  let i = 0;
  const n = code.length;
  let lastNonWs = '';
  let prevIdent = '';

  const regexPrefixKeywords = new Set(['return', 'throw', 'case', 'typeof', 'void', 'delete', 'in', 'of', 'new', 'else', 'do']);

  function canStartRegex() {
    if (!lastNonWs) return true;
    if ('(,=:[!&|?{};~^+-*%<>'.includes(lastNonWs)) return true;
    return regexPrefixKeywords.has(prevIdent);
  }

  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i += 1;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    // Single or double quoted string
    if (ch === '"' || ch === "'") {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = code[i];
        out += c;
        i += 1;
        if (c === '\\' && i < n) {
          out += code[i];
          i += 1;
        } else if (c === quote) {
          break;
        }
      }
      lastNonWs = quote;
      prevIdent = '';
      continue;
    }
    // Template literal
    if (ch === '`') {
      out += ch;
      i += 1;
      while (i < n) {
        const c = code[i];
        out += c;
        i += 1;
        if (c === '\\' && i < n) {
          out += code[i];
          i += 1;
        } else if (c === '`') {
          break;
        }
      }
      lastNonWs = '`';
      prevIdent = '';
      continue;
    }
    // Regex literal
    if (ch === '/' && canStartRegex()) {
      out += ch;
      i += 1;
      let inClass = false;
      while (i < n) {
        const c = code[i];
        out += c;
        i += 1;
        if (c === '\\' && i < n) {
          out += code[i];
          i += 1;
        } else if (c === '[') {
          inClass = true;
        } else if (c === ']') {
          inClass = false;
        } else if (c === '/' && !inClass) {
          while (i < n && /[a-z]/i.test(code[i])) {
            out += code[i];
            i += 1;
          }
          break;
        }
      }
      lastNonWs = '/';
      prevIdent = '';
      continue;
    }
    // Whitespace folding
    if (/\s/.test(ch)) {
      let sawNewline = false;
      while (i < n && /\s/.test(code[i])) {
        if (code[i] === '\n') sawNewline = true;
        i += 1;
      }
      const nextCh = code[i] || '';
      const needSep =
        (/[a-zA-Z0-9_$]/.test(lastNonWs) && /[a-zA-Z0-9_$]/.test(nextCh)) ||
        (sawNewline && lastNonWs && !'{},;:(+-*/=!<>&|?'.includes(lastNonWs) && !'});,'.includes(nextCh));
      if (needSep) {
        out += sawNewline ? '\n' : ' ';
      }
      continue;
    }

    // Track identifier for regex disambiguation
    if (/[a-zA-Z0-9_$]/.test(ch)) {
      let ident = '';
      while (i < n && /[a-zA-Z0-9_$]/.test(code[i])) {
        ident += code[i];
        out += code[i];
        i += 1;
      }
      prevIdent = ident;
      lastNonWs = ident[ident.length - 1];
      continue;
    }

    out += ch;
    lastNonWs = ch;
    prevIdent = '';
    i += 1;
  }

  return out.trim();
}

// Generate offline static-data bundle for zero-error file:// previews
const dataKeys = [
  'data/products.json',
  'data/projects.json',
  'data/reviews.json',
  'data/skills.json',
  'data/studio.json',
  'cms/publishing-config.json'
];
const dataMap = {};
for (const rel of dataKeys) {
  dataMap[rel] = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}
const staticDataJs = `window.__STUDIO_DATA__=${JSON.stringify(dataMap)};`;
new vm.Script(staticDataJs, { filename: 'js/static-data.min.js' });
fs.writeFileSync(path.join(ROOT, 'js/static-data.min.js'), staticDataJs);
assetHashes['js/static-data.min.js'] = shortHash(staticDataJs);
console.log(`Built js/static-data.min.js (${staticDataJs.length} bytes) [syntax OK]`);

// Build CSS bundle
const cssSources = ['css/style.css', 'css/animations.css', 'css/responsive.css'];
const combinedCss = cssSources.map((rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')).join('\n');
const minCss = minifyCss(combinedCss);
fs.writeFileSync(path.join(ROOT, 'css/app.min.css'), minCss);
assetHashes['css/app.min.css'] = shortHash(minCss);
console.log(`Built css/app.min.css (${combinedCss.length} -> ${minCss.length} bytes)`);

// Build JS bundles
const jsTargets = [
  { out: 'js/core.min.js', inputs: ['js/utils.js', 'js/navigation.js'] },
  { out: 'js/filters.min.js', inputs: ['js/filters.js'] },
  { out: 'js/products.min.js', inputs: ['js/products.js'] },
  { out: 'js/reviews.min.js', inputs: ['js/reviews.js'] },
  { out: 'js/projects.min.js', inputs: ['js/projects.js'] },
  { out: 'js/main.min.js', inputs: ['js/main.js'] },
  { out: 'js/guard.min.js', inputs: ['js/guard.js'] }
];

for (const target of jsTargets) {
  const combined = target.inputs.map((rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')).join('\n');
  const minified = minifyJs(combined);
  // Verify syntax integrity
  new vm.Script(minified, { filename: target.out });
  fs.writeFileSync(path.join(ROOT, target.out), minified);
  assetHashes[target.out] = shortHash(minified);
  console.log(`Built ${target.out} (${combined.length} -> ${minified.length} bytes) [syntax OK]`);
}

// Assemble hardened dist/ bundle (omitting unminified commented source files & scripts)
const DIST = path.join(ROOT, 'dist');
fs.rmSync(DIST, { recursive: true, force: true });

function copyCleanFile(rel, transform) {
  const src = path.join(ROOT, rel);
  if (!fs.existsSync(src)) return;
  const dst = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (transform) {
    fs.writeFileSync(dst, transform(fs.readFileSync(src, 'utf8')));
  } else {
    fs.copyFileSync(src, dst);
  }
}

function copyDir(relDir) {
  const srcDir = path.join(ROOT, relDir);
  if (!fs.existsSync(srcDir)) return;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const rel = path.join(relDir, entry.name);
    if (entry.isDirectory()) {
      copyDir(rel);
    } else if (entry.name.toLowerCase().endsWith('.json')) {
      copyCleanFile(rel, (txt) => JSON.stringify(JSON.parse(txt)));
    } else {
      copyCleanFile(rel);
    }
  }
}

function minifyHtml(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(css\/app\.min\.css|js\/[a-z-]+\.min\.js)(?=["'])/g, (m) => (
      assetHashes[m] ? `${m}?v=${assetHashes[m]}` : m
    ))
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const htmlFiles = ['index.html', '404.html', 'pages/products.html', 'pages/product-details.html', 'pages/projects.html', 'pages/about.html'];
for (const rel of htmlFiles) copyCleanFile(rel, minifyHtml);
for (const rel of ['favicon.ico', 'robots.txt', 'sitemap.xml', 'css/app.min.css']) copyCleanFile(rel);
for (const rel of ['js/static-data.min.js', ...jsTargets.map((t) => t.out)]) copyCleanFile(rel);
copyDir('data');
copyDir('assets');
copyDir('cms');
copyCleanFile('cms/cms.js', (code) => {
  const min = minifyJs(code);
  new vm.Script(min, { filename: 'dist/cms/cms.js' });
  return min;
});
console.log('Assembled hardened production dist/ bundle (unminified source omitted)');
