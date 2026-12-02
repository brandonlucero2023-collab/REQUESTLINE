(() => {
  const workspace = $('djWorkspace');
  const nav = document.querySelector('.desktop-dj-tabs');
  const tabs = [...nav.querySelectorAll('[data-desktop-tab]')];
  const panels = [...workspace.querySelectorAll('[data-desktop-view]')];

  function openView(view, focus = false) {
    const selected = tabs.find(tab => tab.dataset.desktopTab === view);
    if (!selected) return;
    workspace.dataset.desktopCurrent = view;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab === selected));
    for (const panel of panels) {
      panel.toggleAttribute('data-desktop-hidden', !panel.dataset.desktopView.split(' ').includes(view));
    }
    if (focus) selected.focus();
  }

  function showDesktopDashboard() {
    if (!current || guestSlug) return;
    document.body.classList.add('signed-in-dj');
    $('desktopDJName').textContent = current.name;
    $('desktopGuestLink').href = '/?' + new URLSearchParams({dj: current.slug});
  }

  nav.addEventListener('click', event => {
    const tab = event.target.closest('[data-desktop-tab]');
    if (tab) openView(tab.dataset.desktopTab);
  });
  workspace.addEventListener('click', event => {
    const link = event.target.closest('[data-desktop-open]');
    if (link) openView(link.dataset.desktopOpen, true);
  });
  window.addEventListener('requestline:dashboard-view', event => openView(event.detail));
  window.addEventListener('requestline:dj-ready', showDesktopDashboard);
  openView('overview');
  showDesktopDashboard();
})();
