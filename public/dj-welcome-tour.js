(() => {
  const dialog = $('djWelcomeTour');
  const tabs = [...$('djTourTabs').querySelectorAll('button')];
  const next = $('djTourNext');
  let active = 0;
  let dismissed = false;

  function selectStop(index) {
    active = index;
    tabs.forEach((tab, position) => {
      const selected = position === index;
      tab.setAttribute('aria-pressed', String(selected));
      $(tab.getAttribute('aria-controls')).hidden = !selected;
    });
    next.textContent = index === tabs.length - 1 ? 'Done' : 'Next →';
  }

  function dismissalKey() {
    return 'requestline.dj-welcome-tour.' + current.id;
  }

  function finishTour() {
    if (!dialog.open || !current) return;
    dismissed = true;
    dialog.close();
    try { localStorage.setItem(dismissalKey(), 'seen'); } catch {}
    void api('/api/me/dashboard-tour-complete', 'POST').catch(() => {
      // The local dismissal still applies if the account update cannot be saved.
    });
  }

  window.addEventListener('requestline:dj-welcome-tour', () => {
    if (dismissed || !current || dialog.open) return;
    try { if (localStorage.getItem(dismissalKey())) return; } catch {}
    selectStop(0);
    dialog.showModal();
  });

  tabs.forEach((tab, index) => tab.addEventListener('click', () => selectStop(index)));
  $('djTourSkip').addEventListener('click', finishTour);
  next.addEventListener('click', () => {
    if (active === tabs.length - 1) finishTour();
    else {
      selectStop(active + 1);
      tabs[active].focus();
    }
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    finishTour();
  });
})();
