(() => {
  const storageKey = 'requestline.guest-favorite-djs';
  const tabs = document.getElementById('guestToolTabs');
  const list = document.getElementById('guestFavoriteList');
  const favoriteButton = document.getElementById('favoriteGuestDJ');
  let profile = typeof activeGuestProfile === 'undefined' ? undefined : activeGuestProfile;
  let refreshing = false;
  let alertTimer;

  const alert = document.createElement('p');
  alert.className = 'guest-favorite-alert';
  alert.setAttribute('role', 'status');
  document.body.append(alert);

  function showAlert(message) {
    clearTimeout(alertTimer);
    alert.textContent = message;
    alertTimer = setTimeout(() => { alert.textContent = ''; }, 10000);
  }

  function readFavorites() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(saved)) return saved.filter(dj => dj && /^[a-z0-9-]{3,35}$/.test(dj.slug) && typeof dj.name === 'string');
    } catch {}
    return [];
  }

  function saveFavorites(favorites) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(favorites));
      return true;
    } catch {
      showAlert('This browser couldn’t update the DJs you follow.');
      return false;
    }
  }

  function syncFavoriteButton(favorites) {
    if (!favoriteButton || !profile) return;
    const isSaved = favorites.some(dj => dj.slug === profile.slug);
    favoriteButton.hidden = false;
    const followNote = document.getElementById('guestFollowNote');
    if (followNote) followNote.hidden = false;
    favoriteButton.setAttribute('aria-pressed', String(isSaved));
    favoriteButton.textContent = isSaved ? '♥ Following' : '♡ Follow DJ';
    document.getElementById('guestFavoriteShortcut').hidden = !isSaved;
  }

  function renderFavorites(favorites) {
    syncFavoriteButton(favorites);
    if (!list) return;
    document.getElementById('guestFavoritesEmpty').hidden = Boolean(favorites.length);
    list.replaceChildren();
    for (const dj of favorites) {
      const row = document.createElement('li');
      const link = document.createElement('a');
      link.href = '/?' + new URLSearchParams({dj: dj.slug});
      link.textContent = dj.name;
      const status = document.createElement('span');
      status.className = 'guest-favorite-status';
      status.textContent = dj.requestsOpen ? 'Accepting requests' : dj.djStatus === 'live' ? 'DJing live' : 'Requests closed';
      row.append(link, status);
      list.append(row);
    }
  }

  function updateStatuses(records) {
    const favorites = readFavorites();
    const available = [];
    let changed = false;
    const next = favorites.map(saved => {
      const dj = records.get(saved.slug);
      if (!dj) return saved;
      const current = {slug: dj.slug, name: dj.name, requestsOpen: Boolean(dj.requestsOpen), djStatus: dj.djStatus};
      if (saved.requestsOpen === false && current.requestsOpen) available.push(current.name);
      changed ||= JSON.stringify(saved) !== JSON.stringify(current);
      return current;
    });
    if (!changed || !saveFavorites(next)) return;
    renderFavorites(next);
    if (available.length) {
      const message = available.length === 1
        ? available[0] + ' is now accepting requests.'
        : available.length + ' DJs you follow are now accepting requests.';
      showAlert(message);
    }
  }

  if (tabs) {
    const buttons = [...tabs.querySelectorAll('button')];
    const select = button => {
      for (const item of buttons) {
        const active = item === button;
        item.setAttribute('aria-pressed', String(active));
        document.getElementById(item.getAttribute('aria-controls')).hidden = !active;
      }
    };
    function openFavoritesFromLink() {
      if (location.hash !== '#guestFavorites') return;
      select(buttons[2]);
      document.getElementById('guestFavorites').scrollIntoView({block: 'nearest'});
    }
    tabs.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (buttons.includes(button)) select(button);
    });
    window.addEventListener('hashchange', openFavoritesFromLink);
    openFavoritesFromLink();
  }

  window.addEventListener('requestline:guest-dj-profile', ({detail: dj}) => {
    profile = dj;
    updateStatuses(new Map([[dj.slug, dj]]));
    syncFavoriteButton(readFavorites());
  });

  favoriteButton?.addEventListener('click', () => {
    if (!profile) return;
    const favorites = readFavorites();
    const saved = favorites.some(dj => dj.slug === profile.slug);
    const {slug, name, requestsOpen, djStatus} = profile;
    const next = saved ? favorites.filter(dj => dj.slug !== slug) : [...favorites, {slug, name, requestsOpen, djStatus}];
    if (!saveFavorites(next)) return;
    renderFavorites(next);
    showAlert(saved ? 'Unfollowed ' + name + '.' : 'Now following ' + name + '. You’ll get an alert here when they start accepting requests.');
  });

  async function refreshFavorites() {
    if (refreshing || document.hidden || !readFavorites().length) return;
    refreshing = true;
    try {
      const response = await fetch('/api/djs', {cache: 'no-store'});
      if (!response.ok) return;
      const {djs} = await response.json();
      updateStatuses(new Map(djs.map(dj => [dj.slug, dj])));
    } catch {
      // Keep the last known status until the next check.
    } finally {
      refreshing = false;
    }
  }

  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) renderFavorites(readFavorites());
  });
  document.addEventListener('visibilitychange', refreshFavorites);
  renderFavorites(readFavorites());
  void refreshFavorites();
  setInterval(refreshFavorites, 20000);
})();
