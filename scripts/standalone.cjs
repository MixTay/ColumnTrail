'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function build() {
  const read = name => fs.readFileSync(path.join(__dirname, '..', 'docs', name), 'utf8').replace(/\r\n/g, '\n');
  const css = read('styles.css');
  const sources = ['columntrail.js', 'app.js'].map(read);
  // Restrict the single file to the exact scripts and styles it ships with.
  const hash = source => "'sha256-" + createHash('sha256').update(source).digest('base64') + "'";
  let html = read('index.html')
    .replace("script-src 'self'", 'script-src ' + sources.map(hash).join(' '))
    .replace("style-src 'self'", 'style-src ' + hash(css))
    .replace('<link rel="stylesheet" href="styles.css">', () => `<style>${css}</style>`);
  for (const [i, name] of ['columntrail.js', 'app.js'].entries()) {
    html = html.replace(`<script src="${name}"></script>`, () => `<script>${sources[i]}</script>`);
  }
  return html;
}

if (require.main === module) {
  const out = path.join(__dirname, '..', 'dist');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'ColumnTrail.html'), build());
  console.log('Built dist/ColumnTrail.html');
}

module.exports = build;
