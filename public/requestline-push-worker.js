'use strict';

const queueUrl = '/?view=dj&tab=requests';
const tipUrl = '/?view=dj&tab=tips';

function requestTarget(message) {
  if (message.kind === 'tip') return tipUrl;
  if (['song', 'birthday', 'reply'].includes(message.kind) && typeof message.requestId === 'string' && /^[a-f0-9]{48}$/.test(message.requestId)) {
    // A fragment keeps the receipt identifier out of HTTP logs and referrer URLs.
    return queueUrl + '#request=' + message.requestId;
  }
  return queueUrl;
}

function safeTarget(url) {
  if (url === tipUrl) return tipUrl;
  return typeof url === 'string' && /^\/\?view=dj&tab=requests#request=[a-f0-9]{48}$/.test(url) ? url : queueUrl;
}

self.addEventListener('push', event => {
  let message = {};
  try { message = event.data?.json() || {}; } catch {}
  const brand = value => String(value || '').replace(/\brequest[\s_-]*line\b/gi, 'REQUESTDROP');
  const title = brand(message.title);
  event.waitUntil(self.registration.showNotification(title.startsWith('REQUESTDROP') ? title : title ? 'REQUESTDROP · ' + title : 'REQUESTDROP', {
    body: brand(message.body) || 'Open your DJ dashboard for an update.',
    icon: '/requestline-icon-192.png?v=requestdrop-v4',
    data: {url: requestTarget(message)}
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const targetUrl = safeTarget(event.notification.data?.url);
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

