const normalize = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') || '';
const credits = artist => String(artist || '').split(/\s*(?:,|;|\s&\s|\sfeat\.?\s|\sft\.?\s)\s*/i)
  .map(normalize).filter(Boolean);

const lookups = new Map();
// Apple's search can interpret this title as an artist instead of a track.
const verifiedTracks = new Map([
  [JSON.stringify(['lady gaga', ['peso pluma', 'gabito ballesteros', 'junior h']]), 1694412892]
]);

function trackPreview(track) {
  const title = normalize(track?.song);
  const artists = credits(track?.artist);
  if (!title || !artists.length) return Promise.resolve(null);
  const key = JSON.stringify([title, artists]);
  if (verifiedTracks.has(key)) return Promise.resolve({id: verifiedTracks.get(key)});
  const now = Date.now();
  const cached = lookups.get(key);
  if (cached?.expires > now) return cached.result;
  if (lookups.size >= 256) lookups.delete(lookups.keys().next().value);

  const query = new URLSearchParams({
    term: track.song + ' ' + String(track.artist).split(/,|;|\s&\s|\sfeat\.?\s|\sft\.?\s/i)[0],
    country: 'US', media: 'music', entity: 'song', limit: '20'
  });
  const lookup = {expires: now + 10 * 60 * 1000};
  lookup.result = (async () => {
    try {
      const response = await fetch('https://itunes.apple.com/search?' + query, {signal: AbortSignal.timeout(4500)});
      if (!response.ok) throw new Error('Catalog unavailable');
      const {results} = await response.json();
      const match = results.find(item => {
        const listed = credits(item.artistName);
        return item.kind === 'song' && item.previewUrl && Number.isSafeInteger(item.trackId) &&
          normalize(item.trackName) === title && artists.every(artist => listed.includes(artist));
      });
      return match ? {id: match.trackId} : null;
    } catch {
      lookup.expires = Date.now() + 30 * 1000;
      return null;
    }
  })();
  lookups.set(key, lookup);
  return lookup.result;
}

module.exports = {trackPreview};
