const {createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual} = require('node:crypto');
const {smsAvailable, smsNumber, sendText} = require('./request-sms');

const brevoKey = process.env.BREVO_API_KEY?.trim();
const brevoSender = process.env.REQUESTLINE_RECOVERY_BREVO_SENDER?.trim();
const resendKey = process.env.RESEND_API_KEY?.trim();
const resendSender = process.env.REQUESTLINE_RECOVERY_FROM?.trim();
const useBrevo = Boolean(brevoKey && brevoSender);
const emailKey = useBrevo ? brevoKey : resendKey;
const channels = {email: useBrevo || Boolean(resendKey && resendSender), sms: smsAvailable};
const tenMinutes = 600000;
const resetNotice = 'If that sign-in has a verified recovery contact for this option, we’ll send a code.';
const codeError = 'That code is invalid or expired. Request a new code and try again.';
const limits = new Map();

function makePasswordHash(salt, password) {
  return 'scrypt:' + scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(dj, password) {
  if (typeof dj?.passwordHash !== 'string' || typeof password !== 'string' || !password) return false;
  const expected = dj.passwordHash;
  const hash = expected.startsWith('scrypt:')
    ? makePasswordHash(dj.salt, password)
    : createHash('sha256').update(dj.salt + password).digest('hex');
  return hash.length === expected.length && timingSafeEqual(Buffer.from(hash), Buffer.from(expected));
}

function normalizeAccountEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email) ? email : null;
}

function findEmailAccount(djs, email) {
  const matches = djs.filter(dj => normalizeAccountEmail(dj.recoveryContacts?.email) === email);
  return matches.length === 1 ? matches[0] : undefined;
}

function normalizeContact(channel, value) {
  return channel === 'sms' ? smsNumber(value) : normalizeAccountEmail(value);
}

function maskContact(channel, value) {
  if (channel === 'sms') return '••• ••• ' + value.slice(-4);
  const at = value.lastIndexOf('@');
  return value[0] + '•••' + value.slice(at);
}

function limited(key, limit, window) {
  const now = Date.now();
  for (const [entry, data] of limits) if (data.expires <= now) limits.delete(entry);
  const current = limits.get(key);
  if (current && current.count >= limit) return true;
  if (!current && limits.size >= 3000) return true;
  limits.set(key, current ? {...current, count: current.count + 1} : {count: 1, expires: now + window});
  return false;
}

function digest(dj, purpose, channel, code) {
  const key = channel === 'email' ? emailKey : process.env.TWILIO_AUTH_TOKEN?.trim();
  return createHmac('sha256', key || dj.salt).update(dj.id + '|' + purpose + '|' + code).digest('hex');
}

function challenge(dj, purpose, channel) {
  const code = String(randomInt(10000000, 100000000));
  const now = Date.now();
  return {code, record: {channel, digest: digest(dj, purpose, channel, code), created: now, expires: now + tenMinutes, tries: 0}};
}

function validCode(dj, purpose, record, value) {
  if (!record || record.expires <= Date.now() || record.tries >= 5 ||
      typeof value !== 'string' || !/^\d{8}$/.test(value)) return false;
  return timingSafeEqual(Buffer.from(record.digest), Buffer.from(digest(dj, purpose, record.channel, value)));
}

async function deliver(channel, contact, code, purpose) {
  const text = 'REQUESTDROP: Your ' + (purpose === 'reset' ? 'password reset' : purpose === 'signup' ? 'account registration' : 'recovery verification') +
    ' code is ' + code + '. It expires in 10 minutes. Do not share it.';
  if (channel === 'sms') return (await sendText(contact, text + ' Reply STOP to opt out.')) === 'submitted';
  try {
    const subject = 'Your REQUESTDROP verification code';
    const url = useBrevo ? 'https://api.brevo.com/v3/smtp/email' : 'https://api.resend.com/emails';
    const credentials = useBrevo ? {'api-key': brevoKey} : {Authorization: 'Bearer ' + resendKey};
    const message = useBrevo
      ? {sender: {name: 'REQUESTDROP', email: brevoSender}, to: [{email: contact}], subject, textContent: text}
      : {from: resendSender, to: [contact], subject, text};
    const response = await fetch(url, {
      method: 'POST',
      headers: {...credentials, 'Content-Type': 'application/json'},
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(4500),
      redirect: 'error'
    });
    await response.body?.cancel();
    if (!response.ok) console.error('Recovery email provider returned HTTP ' + response.status);
    return response.ok;
  } catch {
    return false;
  }
}

async function handleRecovery(req, res, pathname, state, {auth, send, body, saveState, token, emailOnly=false}) {
  const route = pathname.slice('/api/recovery/'.length);
  const method = req.method;
  if (method === 'GET' && route === 'options') return send(res, 200, {channels});

  const setup = route === 'setup' || route === 'verify-contact';
  const viewer = setup ? auth(req) : null;
  if (setup && !viewer) return send(res, 401, {error: 'Sign in required'});
  if (method === 'GET' && route === 'setup') {
    const contacts = {};
    for (const [channel, value] of Object.entries(viewer.recoveryContacts || {})) contacts[channel] = maskContact(channel, value);
    return send(res, 200, {channels, contacts});
  }
  if (method !== 'POST') return send(res, 404, {error: 'Not found'});
  const input = await body(req, 3000);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return send(res, 400, {error: 'Invalid request'});
  const channel = typeof input?.channel === 'string' && Object.hasOwn(channels, input.channel) ? input.channel : '';
  const source = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',').pop().trim().slice(0, 64);
  const identifier = typeof input.identifier === 'string' ? input.identifier.trim().toLowerCase()
    : typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  const email = normalizeAccountEmail(identifier);
  const validHandle = /^[a-z0-9-]{3,35}$/.test(identifier);
  const replace = async (dj, next) => saveState({...state, djs: state.djs.map(item => item === dj ? next : item)});

  if (route === 'setup') {
    if (emailOnly && channel !== 'email') return send(res, 400, {error: 'Choose email recovery in the native app.'});
    if (limited('setup:' + viewer.id, 6, tenMinutes)) return send(res, 429, {error: 'Wait before requesting another code.'});
    if (!channels[channel]) return send(res, 503, {error: 'This recovery method is unavailable.'});
    if (!verifyPassword(viewer, input.password)) return send(res, 400, {error: 'Enter your current password.'});
    const contact = normalizeContact(channel, input.contact);
    if (!contact) return send(res, 400, {error: 'Enter a valid recovery email or US mobile number.'});
    const contactKey = createHash('sha256').update(channel + ':' + contact.toLowerCase()).digest('hex');
    if (limited('contact:' + contactKey, 4, tenMinutes)) return send(res, 429, {error: 'Wait before requesting another code.'});
    const {code, record} = challenge(viewer, 'setup', channel);
    await replace(viewer, {...viewer, recoverySetup: {...record, contact}});
    if (!await deliver(channel, contact, code, 'setup')) {
      return send(res, 502, {error: 'Could not send a verification code. Try again later.'});
    }
    return send(res, 200, {message: 'Verification code sent. Enter it to save your recovery contact.'});
  }

  if (route === 'verify-contact') {
    const record = viewer.recoverySetup;
    if (emailOnly && record?.channel !== 'email') return send(res, 400, {error: 'Request an email verification code first.'});
    if (!validCode(viewer, 'setup', record, input?.code)) {
      if (record && record.expires > Date.now() && record.tries < 5) {
        await replace(viewer, {...viewer, recoverySetup: {...record, tries: record.tries + 1}});
      }
      return send(res, 400, {error: codeError});
    }
    if (record.channel === 'email' && require('./universal-account').emailInUse(state, record.contact, viewer)) {
      return send(res, 409, {error: 'That email is already linked to an account. Use another email.'});
    }
    const next = {...viewer, ...(record.channel==='email'?{loginEmail:normalizeAccountEmail(record.contact)}:{}), recoveryContacts: {...viewer.recoveryContacts, [record.channel]: record.contact}};
    delete next.recoverySetup;
    delete next.recoveryReset;
    await replace(viewer, next);
    return send(res, 200, {message: record.channel === 'email'
      ? 'Email verified. You can now use it to sign in and reset your password.'
      : 'Recovery contact verified and saved.'});
  }

  const findAccount = () => email ? findEmailAccount(state.djs, email)
    : require('./dj-handles').findByHandle(state.djs, identifier);
  if (route === 'start') {
    if (limited('start:' + source, 10, tenMinutes) || (!email && !validHandle) ||
        limited('start-account:' + createHash('sha256').update(identifier).digest('hex'), 4, tenMinutes) ||
        (channel === 'email' && !email && input.identifier !== undefined) || !channels[channel]) return send(res, 200, {message: resetNotice});
    send(res, 200, {message: resetNotice});
    const dj = findAccount();
    const contact = dj?.recoveryContacts?.[channel];
    if (contact && (!dj.recoveryReset || Date.now() - dj.recoveryReset.created >= 60000)) {
      const {code, record} = challenge(dj, 'reset', channel);
      try {
        await replace(dj, {...dj, recoveryReset: record});
        void deliver(channel, contact, code, 'reset');
      } catch {
        console.error('Could not save recovery challenge');
      }
    }
    return;
  }

  if (route === 'finish') {
    if (limited('finish:' + source, 30, tenMinutes) || (!email && !validHandle)) return send(res, 400, {error: codeError});
    const password = input?.password;
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return send(res, 400, {error: 'Choose a password between 8 and 128 characters.'});
    }
    const dj = findAccount();
    const record = dj?.recoveryReset;
    if (!dj || !validCode(dj, 'reset', record, input.code)) {
      if (record && record.expires > Date.now() && record.tries < 5) {
        await replace(dj, {...dj, recoveryReset: {...record, tries: record.tries + 1}});
      }
      return send(res, 400, {error: codeError});
    }
    const salt = randomBytes(24).toString('hex');
    const next = {...dj, salt, passwordHash: makePasswordHash(salt, password), token: token()};
    delete next.recoveryReset;
    delete next.recoverySetup;
    delete next.bridgeKey;
    await replace(dj, next);
    return send(res, 200, {message: 'Password reset. Sign in with your new password.'});
  }
  return send(res, 404, {error: 'Not found'});
}

const registrationEmailAvailable=()=>channels.email;
const sendRegistrationCode=(email,code)=>channels.email?deliver('email',email,code,'signup'):Promise.resolve(false);
module.exports = {registrationEmailAvailable,sendRegistrationCode,handleRecovery, makePasswordHash, verifyPassword, normalizeAccountEmail, findEmailAccount};
