const test = require('node:test');
const assert = require('node:assert/strict');
const {normalizeHandle, findByHandle, changeHandle} = require('../dj-handles');
test('valid handles and Instagram profile links normalize', () => {
  assert.equal(normalizeHandle(' @OfficialWillieD '), 'officialwillied');
  for (const value of ['https://www.instagram.com/officialwillied/?igsh=example', 'instagram.com/officialwillied', 'httpswwwinstagramcomofficialwillied']) assert.equal(normalizeHandle(value), 'officialwillied');
  for (const value of ['https://example.com/officialwillied', 'https://instagram.com/p/example/', 'https://instagram.com/reels/', 'https://instagram.com.evil.test/officialwillied', 'https://instagram.com/official.willie_d', 'a b', 'ab', 'a'.repeat(36)]) assert.equal(normalizeHandle(value), null);
});
test('renaming preserves ownership and prevents duplicate claims', () => {
  const dj = {id:'1',slug:'old-handle'}, other = {id:'2',slug:'occupied'};
  assert.equal(changeHandle([dj,other], dj, 'OCCUPIED').status, 409);
  const renamed = {...dj,...changeHandle([dj,other], dj, 'new-handle')};
  assert.equal(findByHandle([renamed,other], 'OLD-HANDLE').id, dj.id);
  assert.equal(changeHandle([renamed,other], other, 'old-handle').status, 409);
  assert.equal(changeHandle([renamed,other], renamed, 'old-handle').slug, 'old-handle');
});
test('extracted handles cannot bypass ownership', () => {
  const dj = {id:'1',slug:'old-handle'}, other = {id:'2',slug:'occupied',previousSlugs:['reserved']};
  for (const handle of ['occupied','reserved']) assert.equal(changeHandle([dj,other], dj, 'https://instagram.com/'+handle).status,409);
});
