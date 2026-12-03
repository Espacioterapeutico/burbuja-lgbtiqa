/* eslint-disable no-undef */
// Service Worker de Firebase Cloud Messaging para Burbuja LGBTIQA+
// Maneja notificaciones push en segundo plano (cuando la app está minimizada o cerrada)

importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

firebase.initializeApp({
  apiKey: 'AIzaSyDTLkY_qygH2-ASsRzZK3NyvvT6BfhmYiE',
  authDomain: 'burbuja-lgbtiq.firebaseapp.com',
  projectId: 'burbuja-lgbtiq',
  storageBucket: 'burbuja-lgbtiq.firebasestorage.app',
  messagingSenderId: '492079709998',
  appId: '1:492079709998:web:ae68ab1ccb12ec3683c4bf',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title =
    payload.notification?.title ||
    payload.data?.title ||
    'Burbuja LGBTIQA+ 🫧';

  const body =
    payload.notification?.body ||
    payload.data?.body ||
    'Tienes una nueva notificación en tu espacio seguro.';

  const icon = payload.notification?.icon || payload.data?.icon || '/bubble-icon-192.png';
  const badge = '/bubble-badge-96.png';
  const isZump = payload.data?.type === 'zump';

  const uniqueTag =
    payload.data?.tag || `burbuja-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const options = {
    body,
    icon,
    badge,
    tag: uniqueTag,
    vibrate: isZump ? [200, 100, 200, 100, 300] : [120, 60, 120],
    data: {
      url: payload.data?.url || '/',
      type: payload.data?.type || 'general',
      communityId: payload.data?.communityId || '',
      senderPin: payload.data?.senderPin || '',
    },
  };

  return self.registration.showNotification(title, options);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawData = event.notification?.data || {};
  const nestedData = rawData?.FCM_MSG?.data || rawData;
  const targetUrl = nestedData?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'BURBUJA_NOTIFICATION_CLICK',
            data: nestedData,
          });
          return;
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
