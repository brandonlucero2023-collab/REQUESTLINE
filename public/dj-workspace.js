(() => {
  const dashboard = $('dashboard');
  const workspace = $('djWorkspace');
  const nav = dashboard.querySelector('.desktop-dj-tabs');
  const mobileNav = dashboard.querySelector('.dj-mobile-nav');
  const mobileTools = dashboard.querySelector('.dj-mobile-tools');
  const mobileButtons = [...mobileNav.querySelectorAll('button'), ...mobileTools.querySelectorAll('button')];
  const tabs = [...nav.querySelectorAll('[data-desktop-tab]')];
  const panels = [...workspace.querySelectorAll('[data-desktop-view]')];
  const range = $('djMetricRange');
  const chart = $('djMetricChart');
  const status = $('djMetricStatus');
  const displayNumber = new Intl.NumberFormat();
  let latestRequests = null;

  function openView(view, focus = false) {
    const selected = tabs.find(tab => tab.dataset.desktopTab === view);
    if (!selected) return;
    workspace.dataset.desktopCurrent = view;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab === selected));
    for (const tab of mobileButtons) tab.setAttribute('aria-pressed', String(tab.dataset.desktopOpen === view));
    for (const panel of panels) {
      panel.toggleAttribute('data-desktop-hidden', !panel.dataset.desktopView.split(' ').includes(view));
    }
    if (focus) {
      if (selected.getClientRects().length) selected.focus();
      else {
        const visibleTab = mobileButtons.find(tab => tab.dataset.desktopOpen === view);
        if (visibleTab) visibleTab.focus({preventScroll: true});
        if (visibleTab && mobileNav.contains(visibleTab)) workspace.scrollIntoView({block: 'start'});
      }
    }
  }

  function showDashboard() {
    if (!current || guestSlug) return;
    document.body.classList.add('signed-in-dj');
    $('desktopDJName').textContent = current.name;
    $('desktopGuestLink').href = '/?' + new URLSearchParams({dj: current.slug});
  }

  function drawChart(bins) {
    const ns = 'http://www.w3.org/2000/svg';
    const add = (tag, attrs, content) => {
      const node = document.createElementNS(ns, tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      if (content) node.textContent = content;
      chart.append(node);
      return node;
    };
    chart.replaceChildren();
    chart.hidden = !bins.some(Boolean);
    if (chart.hidden) return;
    const max = Math.max(...bins);
    chart.setAttribute('aria-label', 'Requests per night, highest: ' + max);
    const left = 23, right = 596, top = 16, bottom = 147;
    for (const y of [top, 60, 104, bottom]) {
      add('line', {x1: left, x2: right, y1: y, y2: y, class: 'dj-chart-grid'});
    }
    const points = bins.map((count, i) => [
      left + (right - left) * i / (bins.length - 1),
      bottom - (bottom - top) * count / max
    ]);
    const line = points.map(pair => pair.join(',')).join(' ');
    add('polygon', {points: left + ',' + bottom + ' ' + line + ' ' + right + ',' + bottom, class: 'dj-chart-fill'});
    add('polyline', {points: line, class: 'dj-chart-line'});
    if (bins.length <= 30) for (const [i, [x, y]] of points.entries()) {
      if (bins[i]) add('circle', {cx: x, cy: y, r: 4, class: 'dj-chart-point'});
    }
    add('text', {x: left, y: 174, class: 'dj-chart-caption'}, (bins.length - 1) + ' days ago');
    add('text', {x: right, y: 174, 'text-anchor': 'end', class: 'dj-chart-caption'}, 'Today');
  }

  function showMetrics() {
    if (!latestRequests) return;
    const days = [7, 30, 90].includes(Number(range.value)) ? Number(range.value) : 30;
    const now = new Date();
    // Compare local calendar dates without DST changing the bin index.
    const calendarDay = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
    const startDay = calendarDay(now) - days + 1;
    const bins = Array(days).fill(0);
    let songs = 0, accepted = 0, birthdays = 0;
    for (const request of latestRequests) {
      const date = new Date(request.created);
      const i = calendarDay(date) - startDay;
      if (!Number.isInteger(i) || i < 0 || i >= days || date > now) continue;
      if (request.kind === 'birthday') birthdays++;
      else songs++;
      if (request.status === 'accepted' || request.status === 'played') accepted++;
      bins[i]++;
    }
    $('djMetricSongs').textContent = displayNumber.format(songs);
    $('djMetricAccepted').textContent = displayNumber.format(accepted);
    $('djMetricBirthdays').textContent = displayNumber.format(birthdays);
    status.textContent = songs + birthdays
      ? displayNumber.format(songs + birthdays) + ' requests in this period'
      : 'No requests in this period. Share your QR to get started.';
    drawChart(bins);
  }

  dashboard.addEventListener('click', event => {
    const button = event.target.closest('[data-desktop-tab], [data-desktop-open]');
    if (!button) return;
    openView(button.dataset.desktopTab || button.dataset.desktopOpen, Boolean(button.dataset.desktopOpen));
  });
  range.addEventListener('change', showMetrics);
  window.addEventListener('requestline:dashboard-view', event => openView(event.detail));
  window.addEventListener('requestline:dj-ready', showDashboard);
  window.addEventListener('requestline:dj-requests', event => {
    if (!Array.isArray(event.detail?.requests)) return;
    latestRequests = event.detail.requests;
    const qr = event.detail.qrScans;
    $('djMetricQrTotal').textContent = qr ? displayNumber.format(qr.total) : '—';
    $('djMetricQrBreakdown').textContent = qr
      ? displayNumber.format(qr.today) + ' new today · ' + displayNumber.format(qr.earlier) + ' earlier'
      : 'Scan counts unavailable';
    showMetrics();
  });
  openView('overview');
  showDashboard();
})();
