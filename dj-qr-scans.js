'use strict';

const fs = require('node:fs');
const path = require('node:path');
const dateParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'
});

function pacificDay(now) {
  const fields = Object.fromEntries(dateParts.formatToParts(now).map(({type, value}) => [type, value]));
  return fields.year + '-' + fields.month + '-' + fields.day;
}

function createScanStore({pool, file, now = () => new Date()}) {
  let initialize;
  let state;
  async function ready() {
    if (!initialize) {
      initialize = (async () => {
        await pool.query(`CREATE TABLE IF NOT EXISTS requestline_private.dj_qr_counts (
          dj_id text PRIMARY KEY,
          total bigint NOT NULL,
          day date NOT NULL,
          daily bigint NOT NULL
        )`);
        await pool.query('REVOKE ALL ON TABLE requestline_private.dj_qr_counts FROM PUBLIC, anon, authenticated');
      })().catch(error => { initialize = null; throw error; });
    }
    await initialize;
  }
  function localState() {
    if (state) return state;
    try { state = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; state = {}; }
    return state;
  }

  async function record(djId) {
    const day = pacificDay(now());
    if (pool) {
      await ready();
      await pool.query(`INSERT INTO requestline_private.dj_qr_counts AS c (dj_id, total, day, daily)
        VALUES ($1, 1, $2, 1) ON CONFLICT (dj_id) DO UPDATE SET
        total = c.total + 1,
        day = GREATEST(c.day, EXCLUDED.day),
        daily = CASE WHEN c.day = EXCLUDED.day THEN c.daily + 1
                     WHEN c.day < EXCLUDED.day THEN 1 ELSE c.daily END`, [djId, day]);
      return;
    }
    const previous = localState();
    const old = previous[djId] ?? {total: 0, daily: 0, day};
    const next = {...previous, [djId]: {
      total: old.total + 1,
      daily: old.day === day ? old.daily + 1 : old.day < day ? 1 : old.daily,
      day: old.day > day ? old.day : day
    }};
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file + '.tmp', JSON.stringify(next), {mode: 0o600});
    fs.renameSync(file + '.tmp', file);
    state = next;
  }

  async function counts(djId) {
    const day = pacificDay(now());
    let row;
    if (pool) {
      await ready();
      const result = await pool.query(`SELECT total, daily, to_char(day, 'YYYY-MM-DD') AS day
        FROM requestline_private.dj_qr_counts WHERE dj_id = $1`, [djId]);
      row = result.rows[0];
    } else row = localState()[djId];
    const total = Number(row?.total ?? 0);
    const today = row?.day === day ? Number(row.daily) : 0;
    return {total, today, earlier: total - today};
  }

  async function purgeDJ(djId, client=pool) {
    if (pool) { await ready(); await client.query('DELETE FROM requestline_private.dj_qr_counts WHERE dj_id = $1',[djId]); return; }
    const previous=localState(); if(!Object.hasOwn(previous,djId))return;
    const next={...previous};delete next[djId];
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600});fs.renameSync(file+'.tmp',file);state=next;
  }
  return {record, counts, purgeDJ};
}

// Analytics should never block the guest's landing page or the DJ's queue.
async function bestEffort(promise, fallback) {
  let timer;
  try {
    return await Promise.race([promise, new Promise(resolve => {
      timer = setTimeout(() => resolve(fallback), 650);
    })]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {createScanStore, bestEffort};
