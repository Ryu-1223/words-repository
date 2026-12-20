// PWA の Service Worker に読み込む通知の処理(vite.config.ts の workbox.importScripts)
// サーバー(api/notify.ts)は Firebase Cloud Messaging でデータだけのメッセージを送る。
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const d = payload.data || payload.notification || {};
  const title = d.title || 'マイ単語帳';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: d.body || '今日の復習をしよう',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: 'review', // 同じ通知は1つにまとめる
      data: { url: d.url || '/' },
    }),
  );
});

// 通知をタップしたら、開いているアプリを前面に出す(無ければ開く)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.navigate(url).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
