'use strict';

const queueUrl = '/?view=dj&tab=requests';

self.addEventListener('push', event => {
  let message = {};
  try { message = event.data?.json() || {}; } catch {}
  event.waitUntil(self.registration.showNotification(message.title || 'REQUESTLINE', {
    body: message.body || 'Open your DJ dashboard for an update.',
    icon: '/requestline-icon-192.png',
    data: {url: queueUrl}
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await clients.matchAll({type: 'window', includeUncontrolled: true});
    const dashboard = windows.find(client => new URL(client.url).searchParams.get('view') === 'dj');
    if (dashboard) {
      try {
        const window = await dashboard.navigate(queueUrl);
        if (window) return window.focus();
      } catch {}
    }
    return clients.openWindow(queueUrl);
  })());
});
