'use strict';

const fs = require('node:fs');
const path = require('node:path');
const webPush = require('web-push');

const supportedHosts = new Set(['web.push.apple.com', 'fcm.googleapis.com', 'updates.push.services.mozilla.com']);
const messages = {
  song: {title: 'REQUESTDROP · New song request', body: 'Open your Guest Queue to see what they requested.'},
  birthday: {title: 'REQUESTDROP · New birthday shout-out', body: 'Open your Guest Queue to read the message.'},
  reply: {title: 'REQUESTDROP · Guest replied', body: 'Open your Guest Queue to see their reply.'},
  test: {title: 'REQUESTDROP test alert', body: 'Phone notifications are ready.'}
};

function pushEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    const allowedHost = supportedHosts.has(url.hostname) || url.hostname.endsWith('.push.apple.com');
    if (url.protocol === 'https:' && allowedHost && !url.port && !url.username && !url.password &&
        !url.hash && url.pathname.length > 1) return url.href;
  } catch {}
  return null;
}

function validatedSubscription(value) {
  const endpoint = pushEndpoint(value?.endpoint);
  const {p256dh, auth} = value?.keys || {};
  if (!endpoint || typeof p256dh !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(p256dh) ||
      Buffer.from(p256dh, 'base64url')[0] !== 4 ||
      typeof auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(auth)) return null;
  return {endpoint, keys: {p256dh, auth}};
}

function createPhonePush({pool, file, sendNotification = webPush.sendNotification}) {
  let initialization;
  let local;
  const testTimes = new Map();

  function writeLocal(next) {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file + '.tmp', JSON.stringify(next), {mode: 0o600});
    fs.renameSync(file + '.tmp', file);
    local = next;
  }

  async function initialize() {
    if (!pool) {
      try { local = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        writeLocal({keys: webPush.generateVAPIDKeys(), subscriptions: []});
      }
      return local.keys;
    }
    await pool.query(`CREATE TABLE IF NOT EXISTS requestline_private.push_key (
      singleton boolean PRIMARY KEY CHECK (singleton), keys jsonb NOT NULL
    )`);
    await pool.query(`CREATE TABLE IF NOT EXISTS requestline_private.push_subscriptions (
      endpoint text PRIMARY KEY, dj_id text NOT NULL, subscription jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await pool.query('CREATE INDEX IF NOT EXISTS push_subscriptions_dj_idx ON requestline_private.push_subscriptions (dj_id, updated_at DESC)');
    await pool.query('REVOKE ALL ON requestline_private.push_key, requestline_private.push_subscriptions FROM PUBLIC, anon, authenticated');
    const query = 'SELECT keys FROM requestline_private.push_key WHERE singleton';
    let result = await pool.query(query);
    if (!result.rowCount) {
      await pool.query('INSERT INTO requestline_private.push_key VALUES (true, $1::jsonb) ON CONFLICT DO NOTHING',
        [JSON.stringify(webPush.generateVAPIDKeys())]);
      result = await pool.query(query);
    }
    return result.rows[0].keys;
  }

  function ready() {
    initialization ||= initialize().catch(error => {
      initialization = undefined;
      throw error;
    });
    return initialization;
  }

  async function subscribe(djId, subscription) {
    await ready();
    if (pool) {
      await pool.query(`INSERT INTO requestline_private.push_subscriptions (endpoint, dj_id, subscription)
        VALUES ($1, $2, $3::jsonb) ON CONFLICT (endpoint) DO UPDATE
        SET dj_id = EXCLUDED.dj_id, subscription = EXCLUDED.subscription, updated_at = now()`,
      [subscription.endpoint, djId, JSON.stringify(subscription)]);
      await pool.query(`DELETE FROM requestline_private.push_subscriptions WHERE endpoint IN (
        SELECT endpoint FROM requestline_private.push_subscriptions WHERE dj_id = $1
        ORDER BY updated_at DESC, endpoint OFFSET 12
      ) AND dj_id = $1`, [djId]);
      return;
    }
    const rest = local.subscriptions.filter(row => row.subscription.endpoint !== subscription.endpoint);
    writeLocal({...local, subscriptions: [
      {djId, subscription}, ...rest.filter(row => row.djId === djId).slice(0, 11),
      ...rest.filter(row => row.djId !== djId)
    ]});
  }

  async function unsubscribe(djId, endpoint) {
    await ready();
    if (pool) {
      await pool.query('DELETE FROM requestline_private.push_subscriptions WHERE dj_id = $1 AND endpoint = $2', [djId, endpoint]);
      return;
    }
    writeLocal({...local, subscriptions: local.subscriptions.filter(row => row.djId !== djId || row.subscription.endpoint !== endpoint)});
  }

  async function subscriptionsFor(djId, endpoint) {
    if (pool) {
      const result = await pool.query(`SELECT subscription FROM requestline_private.push_subscriptions
        WHERE dj_id = $1 AND ($2::text IS NULL OR endpoint = $2) ORDER BY updated_at DESC LIMIT 12`, [djId, endpoint || null]);
      return result.rows.map(row => row.subscription);
    }
    return local.subscriptions.filter(row => row.djId === djId && (!endpoint || row.subscription.endpoint === endpoint))
      .map(row => row.subscription);
  }

  async function send(djId, kind, endpoint, cents, requestId) {
    const keys = await ready();
    const subscriptions = await subscriptionsFor(djId, endpoint);
    const message = kind === 'tip'
      ? {title:'REQUESTDROP · 💜 Tip received!', body:new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100)+' confirmed on REQUESTDROP.'}
      : messages[kind];
    const safeRequestId = ['song', 'birthday', 'reply'].includes(kind) && typeof requestId === 'string' && /^[a-f0-9]{48}$/.test(requestId) ? requestId : undefined;
    const payload = JSON.stringify({...message, kind, ...(safeRequestId ? {requestId: safeRequestId} : {})});
    const results = await Promise.all(subscriptions.map(async subscription => {
      if (!validatedSubscription(subscription)) return false;
      try {
        await sendNotification(subscription, payload, {
          vapidDetails: {...keys, subject: 'https://requestdrop.us/'},
          TTL: 300,
          urgency: 'high',
          timeout: 8000
        });
        return true;
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) await unsubscribe(djId, subscription.endpoint);
        return false;
      }
    }));
    return results.some(Boolean);
  }

  async function test(djId, endpoint) {
    const now = Date.now();
    for (const [id, time] of testTimes) if (now - time >= 15000) testTimes.delete(id);
    if (testTimes.has(djId)) return null;
    testTimes.set(djId, now);
    return send(djId, 'test', endpoint);
  }

  async function hasSubscription(djId) {
    await ready();
    if (pool) {
      const result = await pool.query('SELECT EXISTS (SELECT 1 FROM requestline_private.push_subscriptions WHERE dj_id = $1) AS enabled', [djId]);
      return result.rows[0].enabled === true;
    }
    return local.subscriptions.some(row => row.djId === djId);
  }

  async function purgeDJ(djId,client=pool){
    await ready();testTimes.delete(djId);
    if(pool){await client.query('DELETE FROM requestline_private.push_subscriptions WHERE dj_id=$1',[djId]);return;}
    writeLocal({...local,subscriptions:local.subscriptions.filter(row=>row.djId!==djId)});
  }
  return {publicKey: async () => (await ready()).publicKey, subscribe, unsubscribe, send, test, hasSubscription,purgeDJ};
}

module.exports = {createPhonePush, pushEndpoint, validatedSubscription};

