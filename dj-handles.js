'use strict';

// Public handles are case-insensitive and are separate from sign-in emails.
function normalizeHandle(value) {
  if (typeof value !== 'string') return null;
  let handle = value.trim().toLowerCase();
  // Match only a single Instagram profile path, never a post or external URL.
  const profile = /^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([a-z0-9-]+)\/?(?:[?#][^\s]*)?$/.exec(handle);
  if (profile) {
    handle = profile[1];
    if (['p','reel','reels','stories','explore','accounts','direct','about','developer','tv'].includes(handle)) return null;
  } else {
    handle = handle.replace(/^@/, '').replace(/^https?wwwinstagramcom(?=[a-z0-9-]{3,35}$)/, '');
  }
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
  if (!slug) return {error: 'Use 3–35 letters, numbers or hyphens, or paste an Instagram profile link with a compatible username.', status: 400};
  const owner = findByHandle(djs, slug);
  if (owner && owner.id !== dj.id) return {error: 'Username already taken. Please choose another.', status: 409};
  return {slug, previousSlugs: [...new Set([...(dj.previousSlugs || []), dj.slug.toLowerCase()])].filter(old => old !== slug)};
}
module.exports = {normalizeHandle, findByHandle, changeHandle};
