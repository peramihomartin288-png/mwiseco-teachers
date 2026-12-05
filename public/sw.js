const CACHE_NAME = 'mwiseco-teachers-shell-v3';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/pwa-icon.svg'];
const API_PREFIXES = [
  '/rest/v1/',
  '/auth/v1/',
  '/functions/v1/',
  '/storage/v1/',
  '/realtime/v1/',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('mwiseco-teachers-') && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(async () => (await caches.match('/index.html')) || (await caches.match('/')))
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data?.text() || '' }
  }
  const title = String(payload.title || 'MWISECO Teachers').slice(0, 120)
  const body = String(payload.body || 'Una ujumbe au taarifa mpya.').slice(0, 300)
  const imageUrl = typeof payload.image === 'string' && payload.image.length <= 2048 && payload.image.startsWith('https://')
    ? payload.image
    : ''
  const targetPath = String(payload.url || '/taarifa')
  const safeUrl = targetPath.startsWith('/') && !targetPath.startsWith('//')
    ? targetPath
    : '/taarifa'
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/pwa-icon.svg',
    badge: '/pwa-icon.svg',
    ...(imageUrl ? { image: imageUrl } : {}),
    tag: String(payload.tag || 'mwiseco-teacher-notification').slice(0, 120),
    renotify: false,
    data: {
      url: safeUrl,
      recipientProfileId: typeof payload.recipientProfileId === 'string' ? payload.recipientProfileId : null,
    },
  }))
})

self.addEventListener('notificationclick', (event) => {
  const path = String(event.notification.data?.url || '/taarifa')
  const safePath = path.startsWith('/') && !path.startsWith('//') ? path : '/taarifa'
  const target = new URL(safePath, self.location.origin).href

  // Keep the notification-click activation alive for the launch request.
  // On Android, openWindow must be attempted directly from this event so
  // Chrome can hand the in-scope URL to the installed standalone PWA.
  const launch = (async () => {
    try {
      const opened = await self.clients.openWindow(target)
      if (opened) {
        try {
          await opened.focus()
        } catch (focusError) {
          console.warn('PWA window opened but could not be focused:', focusError)
        }
        return
      }
    } catch (openError) {
      console.warn('Could not open installed PWA directly; checking existing windows:', openError)
    }

    // If Android already has the PWA/browser window alive, navigate and focus it.
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const sameOriginWindows = windows.filter((client) => {
      try {
        return new URL(client.url).origin === self.location.origin && 'focus' in client
      } catch {
        return false
      }
    })

    // Prefer a window already displaying the target route, otherwise use the
    // first same-origin client as a fallback.
    const existing = sameOriginWindows.find((client) => {
      try {
        return new URL(client.url).pathname === new URL(target).pathname
      } catch {
        return false
      }
    }) || sameOriginWindows[0]

    if (existing) {
      try {
        if (existing.url !== target && 'navigate' in existing) await existing.navigate(target)
        await existing.focus()
      } catch (error) {
        console.warn('Could not focus or navigate an existing MWISECO window:', error)
      }
    }
  })()

  event.notification.close()
  event.waitUntil(launch)
})
