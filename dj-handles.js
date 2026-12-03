'use strict';

// Public handles are case-insensitive and are separate from sign-in emails.
function normalizeHandle(value) {
  if (typeof value !== 'string') return null;
  const handle = value.trim().toLowerCase().replace(/^@/, '');
  return /^[a-z0-9-]{3,35}$/.test(handle) && !/^https?www/.test(handle) ? handle : null;
}
function findByHandle(djs, handle) {
  if (typeof handle !== 'string' || !handle) return undefined;
  const key = handle.toLowerCase();
  return djs.find(dj => dj.slug.toLowerCase() === key) ||
    djs.find(dj => Array.isArray(dj.previousSlugs) && dj.previousSlugs.includes(key));
}
function changeHandle(djs, dj, input) {
  const slug = normalizeHandle(input);
  if (!slug) return {error: 'Use 3–35 letters, numbers or hyphens. Enter a username, not a website or Instagram link.', status: 400};
  const owner = findByHandle(djs, slug);
  if (owner && owner.id !== dj.id) return {error: 'Username already taken. Please choose another.', status: 409};
  return {slug, previousSlugs: [...new Set([...(dj.previousSlugs || []), dj.slug.toLowerCase()])].filter(old => old !== slug)};
}
module.exports = {normalizeHandle, findByHandle, changeHandle};
