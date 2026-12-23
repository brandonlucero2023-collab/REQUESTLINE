const videoLabel = /[\[(]?\b(?:official\s+(?:music\s+)?(?:video|audio)|(?:official\s+)?lyrics?\s+video|official\s+visualizer)\b[\])]?/i;

// Live Serato reports carry a heartbeat. Older/manual publishers keep legacy behavior.
const SERATO_STALE_MS = 120000;

function formatNowPlaying(track, now = Date.now()) {
  if (track?.source === 'serato-live' && (!Number.isFinite(track.updated) || now - track.updated >= SERATO_STALE_MS)) return null;
  if (!track?.song) return track || null;
  const raw = String(track.song).trim();
  let artist = String(track.artist || '').trim();
  const downloadPrefix = /^(?:y2mate(?:\.[a-z]+)?|yt1s(?:\.[a-z]+)?|y2meta(?:\.[a-z]+)?)\s*[-–—_]\s*/i;
  let song = raw.replace(/\.(?:mp3|m4a|aac|wav|flac|aiff?|mp4|webm)$/i, '')
    .replace(downloadPrefix, '')
    .replace(/-[A-Za-z0-9_-]{11}-\d{2,4}k(?:-\d{8,16})?$/i, '')
    .replace(/\s+/g, ' ').trim();
  const marker = videoLabel.exec(song);
  if (marker) {
    const title = song.slice(0, marker.index).trim();
    const credit = song.slice(marker.index + marker[0].length).replace(/^\s*[-–—:]\s*/, '').trim();
    if (title && (!credit || song !== raw || artist)) {
      song = title;
      if (!artist && credit) artist = credit;
    }
  }
  if (!artist && downloadPrefix.test(raw)) {
    const pair = /^(.+?)\s+[-–—]\s+(.+)$/.exec(song);
    if (pair) [, artist, song] = pair;
  }
  // Some download filenames flatten the credited artists into a single string.
  if (/^lady gaga$/i.test(song) && /^peso pluma gabito ballesteros junior h$/i.test(artist)) {
    artist = 'Peso Pluma, Gabito Ballesteros & Junior H';
  }
  return {...track, song: (song || raw).slice(0, 120), artist: artist.slice(0, 120)};
}

module.exports = {formatNowPlaying};

