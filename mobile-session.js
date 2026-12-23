'use strict';
const crypto = require('node:crypto');
const TTL = 7 * 24 * 60 * 60 * 1000;
const digest = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const valid = value => typeof value === 'string' && /^[a-f0-9]{48}$/.test(value);
function findMobileSession(state, token, now = Date.now()) {
  if (!valid(token)) return null;
  const session = (state.mobileSessions || []).find(s => s.hash === digest(token) && s.expires > now);
  if (!session) return null;
  const dj = state.djs.find(x => x.id === session.djId);
  return dj && dj.passwordHash && session.passwordVersion === digest(dj.passwordHash) ? {session,dj} : null;
}
function issueMobileSession(state, dj, now = Date.now()) {
  if (!dj?.passwordHash || !state.djs.some(x => x.id === dj.id)) throw new Error('Invalid DJ');
  const token = crypto.randomBytes(24).toString('hex');
  const session = {hash:digest(token), djId:dj.id, passwordVersion:digest(dj.passwordHash), expires:now+TTL};
  const active = (state.mobileSessions || []).filter(x => x.expires > now);
  const other = active.filter(x => x.djId !== dj.id);
  const own = active.filter(x => x.djId === dj.id && x.passwordVersion === session.passwordVersion).slice(-9);
  return {token,state:{...state,mobileSessions:[...other,...own,session]},expiresAt:session.expires};
}
function revokeMobileSession(state, token) {
  return {...state,mobileSessions:(state.mobileSessions || []).filter(s => s.hash !== digest(token))};
}
module.exports = {findMobileSession,issueMobileSession,revokeMobileSession};
