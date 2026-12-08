const {networkInterfaces} = require('node:os');
const {join} = require('node:path');

// Load the pinned package's Remote module without its native history/database readers.
const remoteModule = join(__dirname, 'node_modules', 'serato-connect', 'dist', 'remote', 'client.js');
const {SeratoRemoteClient} = require(remoteModule);

class LocalSeratoClient extends SeratoRemoteClient {
  // The pinned client advertises the computer's network address over Bonjour.
  // Accept telemetry only from an address belonging to this DJ computer.
  attachSession(session) {
    const address = session.remotePeer.remoteAddress.replace(/^::ffff:/, '').split('%')[0];
    const isLoopback = address === '127.0.0.1' || address === '::1';
    const isLocal = () => Object.values(networkInterfaces()).flat()
      .some(item => item.address.split('%')[0] === address);
    if (isLoopback || isLocal()) super.attachSession(session);
    else session.close();
  }
}

function chooseTrack(decks, upfaders, now) {
  let selected;
  for (const [number, deck] of decks) {
    const volume = upfaders[number];
    if (!deck.track?.title || now - deck.playheadAt > 3000 || !deck.playing || !(volume > 0.02)) continue;
    if (!selected || volume > selected.volume + 0.04 ||
        (Math.abs(volume - selected.volume) <= 0.04 && deck.startedAt > selected.deck.startedAt)) {
      selected = {deck, volume};
    }
  }
  return selected ? {song: selected.deck.track.title, artist: selected.deck.track.artist || ''} : null;
}

function pairedKey() {
  const {bridgeKey} = require('./connection.json');
  if (typeof bridgeKey !== 'string' || !/^[a-f0-9]{48}$/.test(bridgeKey)) throw new Error('Download a new paired companion from REQUESTDROP.');
  return bridgeKey;
}

async function run() {
  const bridgeKey = pairedKey();

  const remote = new LocalSeratoClient({peerName: 'REQUESTDROP', maxFrameBytes: 65536});
  const decks = new Map();
  const streams = new Set();
  let upfaders = [];
  let lastPublished;
  let lastAudible = 0;
  let publishing = false;
  let interval;

  function getDeck(number) {
    if (!decks.has(number)) decks.set(number, {});
    return decks.get(number);
  }

  remote.on('peerConnected', ({remotePort}) => streams.add(remotePort));
  remote.on('paired', () => console.log('Serato connected. Play a track with its channel fader up.'));
  remote.on('peerDisconnected', ({remotePort}) => {
    streams.delete(remotePort);
    if (streams.size) return;
    decks.clear();
    upfaders = [];
    console.log('Waiting for Serato DJ Pro to reconnect…');
  });
  remote.on('deckChange', ({deckId, track}) => {
    Object.assign(getDeck(deckId), {track, playing: false, playheadAt: 0, startedAt: 0});
  });
  remote.on('playhead', ({deckId, playhead}) => {
    const deck = getDeck(deckId);
    const playing = Number.isFinite(playhead.playRate) && Math.abs(playhead.playRate) > 0.02;
    if (playing && !deck.playing) deck.startedAt = Date.now();
    deck.playing = playing;
    deck.playheadAt = Date.now();
  });
  remote.on('mixerChange', ({mixer}) => { upfaders = mixer?.upfaders || []; });
  remote.on('error', (error) => console.error('Serato connection:', error.message));

  async function publishLatest() {
    if (publishing) return;
    const now = Date.now();
    const track = chooseTrack(decks, upfaders, now);
    if (track) lastAudible = now;
    if (!track && (!lastPublished || now - lastAudible < 4000)) return;
    const signature = track ? JSON.stringify(track) : '';
    if (signature === lastPublished) return;

    publishing = true;
    try {
      const response = await fetch('https://requestline-ylof.onrender.com/api/bridge/now-playing', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-Bridge-Key': bridgeKey},
        body: JSON.stringify(track || {song: '', artist: ''}),
        signal: AbortSignal.timeout(10000)
      });
      if (response.status === 401) {
        clearInterval(interval);
        await remote.stop();
        console.error('Pairing expired. Download a new companion from REQUESTDROP.');
        process.exitCode = 1;
        return;
      }
      if (!response.ok) throw new Error('Could not reach REQUESTDROP.');
      lastPublished = signature;
      console.log(track ? 'Now playing: ' + track.song + (track.artist ? ' — ' + track.artist : '') : 'No track playing.');
    } catch (error) {
      console.error(error.message + ' Retrying…');
    } finally {
      publishing = false;
    }
  }

  await remote.start();
  console.log('Waiting for Serato DJ Pro. Open or restart Serato with this window running.');
  interval = setInterval(publishLatest, 800);
  process.once('SIGINT', async () => {
    clearInterval(interval);
    await remote.stop();
  });
}

if (require.main === module && process.argv.includes('--check')) {
  try {
    pairedKey();
    if (typeof SeratoRemoteClient !== 'function') throw new Error('Remote module not available');
    console.log('REQUESTDROP companion self-check passed.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
} else if (require.main === module) {
  run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
module.exports = {chooseTrack};
