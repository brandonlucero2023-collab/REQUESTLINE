'use strict';

const queueUrl = '/?view=dj&tab=requests';

self.addEventListener('push', event => {
  let message = {};
  try { message = event.data?.json() || {}; } catch {}
  const brand = value => String(value || '').replace(/\brequest[\s_-]*line\b/gi, 'REQUESTDROP');
  const title = brand(message.title);
  event.waitUntil(self.registration.showNotification(title.startsWith('REQUESTDROP') ? title : title ? 'REQUESTDROP · ' + title : 'REQUESTDROP', {
    body: brand(message.body) || 'Open your DJ dashboard for an update.',
    icon: '/requestline-icon-192.png?v=requestdrop-v4',
    data: {url: message.kind === 'tip' ? '/?view=dj&tab=tips' : queueUrl}
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const targetUrl = event.notification.data?.url === '/?view=dj&tab=tips' ? '/?view=dj&tab=tips' : queueUrl;
    const windows = await clients.matchAll({type: 'window', includeUncontrolled: true});
    const dashboard = windows.find(client => new URL(client.url).searchParams.get('view') === 'dj');
    if (dashboard) {
      try {
        const window = await dashboard.navigate(targetUrl);
        if (window) return window.focus();
      } catch {}
    }
    return clients.openWindow(targetUrl);
  })());
});
