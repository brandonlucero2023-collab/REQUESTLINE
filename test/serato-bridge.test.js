const test = require('node:test');
const assert = require('node:assert/strict');
const {chooseTrack, shouldPublishTrack, retryDelay, HEARTBEAT_MS, SILENCE_GRACE_MS} = require('../serato-bridge/bridge.cjs');
const {formatNowPlaying} = require('../track-display');

const track = {song: 'Example', artist: 'Test Artist'};
const signature = JSON.stringify(track);
function decision(overrides = {}) {
  return shouldPublishTrack({track, lastPublished: signature, lastPublishedAt: 1000, lastAudible: 1000, now: 1500, ...overrides});
}

test('track changes publish immediately, steady tracks heartbeat only when due', () => {
  assert.equal(decision({lastPublished: undefined}), true);
  assert.equal(decision({track: {song: 'New', artist: ''}}), true);
  assert.equal(decision(), false);
  assert.equal(decision({now: 1000 + HEARTBEAT_MS - 1}), false);
  assert.equal(decision({now: 1000 + HEARTBEAT_MS}), true);
});

test('silence is cleared once after the grace period, not repeatedly or before first play', () => {
  assert.equal(decision({track: null, now: 1000 + SILENCE_GRACE_MS - 1}), false);
  assert.equal(decision({track: null, now: 1000 + SILENCE_GRACE_MS}), true);
  assert.equal(decision({track: null, lastPublished: '', now: 100000}), false);
  assert.equal(decision({track: null, lastPublished: undefined, now: 100000}), false);
});

test('retry backoff is bounded', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 99].map(retryDelay), [1000, 2000, 4000, 8000, 16000, 30000, 30000]);
});

test('track selection excludes silent or stale decks and favors audible playback', () => {
  const decks = new Map([
    [0, {track: {title: 'Silent'}, playing: true, playheadAt: 9500, startedAt: 9000}],
    [1, {track: {title: 'Stale'}, playing: true, playheadAt: 6000, startedAt: 5000}],
    [2, {track: {title: 'Current', artist: 'DJ'}, playing: true, playheadAt: 9900, startedAt: 9500}]
  ]);
  assert.deepEqual(chooseTrack(decks, [0, 1, .5], 10000), {song: 'Current', artist: 'DJ'});
  assert.equal(chooseTrack(decks, [0, 0, 0], 10000), null);
});

test('heartbeat source expires stale track without changing legacy and manual publishers', () => {
  const live = {...track, updated: 1000, source: 'serato-live'};
  assert.deepEqual(formatNowPlaying(live, 120999), live);
  assert.equal(formatNowPlaying(live, 121000), null);
  assert.equal(formatNowPlaying({...live, updated: undefined}, 121000), null);
  for (const source of ['companion', 'companion/manual']) {
    const legacy = {...live, source};
    assert.deepEqual(formatNowPlaying(legacy, 999999), legacy);
  }
});
