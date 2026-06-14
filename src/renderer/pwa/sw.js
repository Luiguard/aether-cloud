const CACHE_NAME = 'aether-cloud-v1';
const SHELL_FILES = [
  '/pwa/calendar.html',
  '/pwa/photos.html',
  '/pwa/contacts.html',
  '/pwa/mail.html',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request).catch(() =>
        new Response(JSON.stringify({ error: 'Offline' }), {
          headers: { 'Content-Type': 'application/json' },
          status: 503,
        })
      )
    );
    return;
  }

  // Intercept Web Share Target (Fotos)
  if (url.pathname === '/pwa/photos/share' && event.request.method === 'POST') {
    event.respondWith((async () => {
      try {
        const formData = await event.request.formData();
        const photoFile = formData.get('photo');
        
        if (photoFile) {
          // Re-upload to local backend
          const uploadData = new FormData();
          uploadData.append('photo', photoFile);
          await fetch('/api/photos/upload', {
            method: 'POST',
            body: uploadData
          });
        }
        
        // Redirect to Photos PWA after share
        return Response.redirect('/pwa/photos.html', 303);
      } catch (err) {
        return Response.redirect('/pwa/photos.html', 303);
      }
    })());
    return;
  }

  // Intercept Web Share Target (Mail)
  if (url.pathname === '/pwa/mail/share' && event.request.method === 'POST') {
    event.respondWith((async () => {
      // In a real implementation, we would extract the attachment and pass it to the mail composer.
      // For now, we just redirect to the mail app with a hash or param.
      return Response.redirect('/pwa/mail.html?shared=1', 303);
    })());
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
