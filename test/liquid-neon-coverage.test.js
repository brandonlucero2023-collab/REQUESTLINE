const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', 'public', name), 'utf8');

test('standalone business card and table station load shared Liquid Neon stylesheet', () => {
  for (const name of ['business-card.html', 'table.html']) {
    const html = read(name);
    const link = /<link\s+rel="stylesheet"\s+href="\/violet-texture\.css(?:\?[^"]*)?">/g;
    assert.equal([...html.matchAll(link)].length, 1, name);
    assert.ok(html.indexOf('/violet-texture.css') < html.indexOf('</head>'), name);
  }
  assert.match(read('violet-texture.css'), /prefers-reduced-motion/);
  assert.match(read('violet-texture.css'), /focus-visible/);
});

test('business card and table station primary actions use the shared button class', () => {
  assert.match(read('business-card.html'), /class="button primary" id="saveContact"/);
  assert.match(read('business-card.html'), /class="primary" type="submit">Save my card/);
  assert.match(read('table.html'), /class="primary" id="song"/);
  assert.match(read('table.html'), /class="primary" id="submit"/);
});
