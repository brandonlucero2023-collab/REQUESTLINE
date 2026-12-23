const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', 'public', name), 'utf8');

test('guest discovery has direct directory links, photo backdrop and an accessible favorites disclosure', () => {
  const html = read('index.html');
  const section = html.match(/<section class="guest-tools guest-discovery"[\s\S]*?<\/section>/)[0];
  assert.match(section, /href="\/djs"[\s\S]*?Find a DJ/);
  assert.match(section, /href="\/venues"[\s\S]*?Find a location/);
  assert.match(section, /id="guestFavoritesToggle" aria-expanded="false" aria-controls="guestFavorites"/);
  assert.match(section, /id="guestFavorites" hidden/);
  assert.match(section, /id="rlInstallButton"/);
  assert.match(html, /url\('\/benefits-dj-requests\.webp'\)/);
  assert.match(html, /guest-discovery-row:focus-visible/);
});

function setup(hash = '') {
  const handlers = {};
  const windowHandlers = {};
  const toggle = {
    expanded: 'false',
    getAttribute: () => toggle.expanded,
    setAttribute: (name, value) => { if (name === 'aria-expanded') toggle.expanded = value; },
    addEventListener: (name, callback) => { handlers[name] = callback; },
  };
  const panel = { hidden: true, scrollIntoView: () => { panel.scrolled = true; } };
  const list = { replaceChildren() {} };
  const empty = { hidden: false };
  const elements = {
    guestFavoritesToggle: toggle, guestFavorites: panel, guestFavoriteList: list, guestFavoritesEmpty: empty
  };
  const location = { hash };
  vm.runInNewContext(read('guest-favorites.js'), {
    document: {
      getElementById: id => elements[id] || null, createElement: () => ({ setAttribute() {} }),
      body: { append() {} }, addEventListener() {}, hidden: false,
    },
    window: { addEventListener: (name, callback) => { windowHandlers[name] = callback; } },
    location, localStorage: { getItem: () => '[]' }, setInterval() {},
    setTimeout() {}, clearTimeout() {},
  });
  return {toggle, panel, handlers, windowHandlers, location};
}

test('following and alerts opens, closes, and supports profile shortcut deep links', () => {
  const {toggle, panel, handlers, windowHandlers, location} = setup();
  assert.equal(panel.hidden, true);
  handlers.click();
  assert.equal(toggle.expanded, 'true');
  assert.equal(panel.hidden, false);
  handlers.click();
  assert.equal(toggle.expanded, 'false');
  assert.equal(panel.hidden, true);
  location.hash = '#guestFavorites';
  windowHandlers.hashchange();
  assert.equal(toggle.expanded, 'true');
  assert.equal(panel.hidden, false);
  assert.equal(panel.scrolled, true);
  assert.equal(setup('#guestFavorites').panel.hidden, false);
});
