(() => {
  const element = (id) => document.getElementById(id);
  const choose = element('chooseFile');
  const stop = element('stopSync');
  const publish = element('publishTrack');
  const manualStatus = element('manualStatus');
  const syncStatus = element('syncStatus');
  const canPickFile = typeof window.showOpenFilePicker === 'function';
  const session = () => localStorage.getItem('rl_token') || sessionStorage.getItem('rl_token');

  const credentials = () => ({token: session(), key: element('bridgeKey').value.trim()});

  let watch;
  let polling = false;
  let sending = false;

  if (!session()) {
    element('signInHint').hidden = false;
    element('bridgeKeyAccess').hidden = false;
  }
  if (!canPickFile) syncStatus.textContent = 'Open in Chrome or Edge to choose a file, or publish a track manually above.';

  function updateButtons() {
    publish.disabled = Boolean(watch) || polling || sending;
    choose.disabled = !canPickFile || Boolean(watch) || polling || sending;
    stop.hidden = !watch;
  }

  async function publishTrack(song, artist, {token, key}) {
    if (!token && !key) {
      throw Object.assign(new Error('Sign in or enter your existing bridge key first.'), {authorization: true});
    }
    const response = await fetch(token ? '/api/now-playing' : '/api/bridge/now-playing', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? {Authorization: 'Bearer ' + token} : {'X-Bridge-Key': key})
      },
      body: JSON.stringify({song, artist}),
      signal: AbortSignal.timeout(12000)
    });
    if (response.status === 401) {
      throw Object.assign(new Error(token ? 'Open the DJ dashboard and sign in again.' : 'Check your bridge key and try again.'), {authorization: true});
    }
    if (!response.ok) throw new Error('REQUESTLINE could not publish the track.');
  }

  function parseTrack(text) {
    const lines = text.trim().split(/\r?\n/).map(line => line.trim());
    if (lines.length === 2 && lines.every(Boolean)) return lines;
    if (lines.length === 1) {
      const match = lines[0].match(/^(.+?)\s+[-–—]\s+(.+)$/);
      if (match) return [match[2], match[1]];
    }
    return null;
  }

  function showSyncStatus(message) {
    if (syncStatus.textContent !== message) syncStatus.textContent = message;
  }

  function stopWatching(message) {
    if (watch) clearTimeout(watch.timer);
    watch = undefined;
    showSyncStatus(message);
    updateButtons();
  }

  async function poll(source) {
    if (watch !== source) return;
    polling = true;
    let phase = 'read';
    try {
      const {token, key} = credentials();
      if (token !== source.credentials.token || (!token && key !== source.credentials.key)) {
        stopWatching('Your sign-in or bridge key changed. Choose the track file again.');
        return;
      }
      const file = await source.handle.getFile();
      const track = file.size <= 16384 ? parseTrack(await file.text()) : null;
      if (watch !== source) return;
      if (!track) {
        showSyncStatus('Waiting for one track with a song title and artist.');
        return;
      }
      const [song, artist] = track.map(value => value.slice(0, 120));
      const signature = JSON.stringify([song, artist]);
      if (source.lastTrack !== signature) {
        phase = 'publish';
        await publishTrack(song, artist, source.credentials);
        source.lastTrack = signature;
      }
      if (watch === source) showSyncStatus('Syncing · Published ' + song + ' — ' + artist);
    } catch (error) {
      if (watch !== source) return;
      if (error.authorization) stopWatching(error.message);
      else if (phase === 'read' && error.name === 'NotAllowedError') stopWatching('File access was removed. Choose the track file again.');
      else showSyncStatus(phase === 'read' ? 'Waiting for the exporter to update the file…' : 'Could not publish. Retrying…');
    } finally {
      polling = false;
      if (watch === source) source.timer = setTimeout(() => poll(source), 2500);
      updateButtons();
    }
  }

  element('manualTrack').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (publish.disabled) return;
    const song = element('song').value.trim();
    const artist = element('artist').value.trim();
    if (!song || !artist) {
      manualStatus.textContent = 'Enter both a song title and an artist.';
      return;
    }
    sending = true;
    updateButtons();
    manualStatus.textContent = 'Publishing…';
    try {
      await publishTrack(song, artist, credentials());
      manualStatus.textContent = 'Published ' + song + ' — ' + artist;
    } catch (error) {
      manualStatus.textContent = error.authorization ? error.message : 'Could not publish. Try again.';
    } finally {
      sending = false;
      updateButtons();
    }
  });

  choose.addEventListener('click', async () => {
    const access = credentials();
    if (!access.token && !access.key) {
      showSyncStatus('Sign in or enter your existing bridge key first.');
      return;
    }
    choose.disabled = true;
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [{description: 'Track text file', accept: {'text/plain': ['.txt']}}]
      });
      watch = {handle, credentials: access};
      manualStatus.textContent = '';
      showSyncStatus('Reading ' + handle.name + '…');
      updateButtons();
      await poll(watch);
    } catch (error) {
      if (error.name !== 'AbortError') showSyncStatus('Could not open the file. Try choosing it from Documents.');
      updateButtons();
    }
  });

  const download = element('downloadSerato');
  const downloadStatus = element('downloadStatus');
  download.addEventListener('click', async () => {
    const token = session();
    if (!token) {
      downloadStatus.textContent = 'Sign in to download a companion paired with your DJ profile.';
      return;
    }
    download.disabled = true;
    downloadStatus.textContent = 'Preparing your companion…';
    try {
      const response = await fetch('/api/me/serato-companion', {method: 'POST', headers: {Authorization: 'Bearer ' + token}});
      if (response.status === 401) throw new Error('Open the DJ dashboard and sign in again.');
      if (!response.ok) throw new Error('Could not prepare the companion. Please try again.');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'REQUESTLINE-Serato-Companion.zip';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      downloadStatus.textContent = 'Unzip the download and open the launcher for your computer. Keep your paired ZIP private.';
    } catch (error) {
      downloadStatus.textContent = error.message;
    } finally {
      download.disabled = false;
    }
  });

  stop.addEventListener('click', () => stopWatching('Sync stopped.'));
  updateButtons();
})();
