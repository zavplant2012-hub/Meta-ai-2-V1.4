const CACHE_NAME = 'meta2-app-v23';
const APP_SHELL_ASSETS = [
  '/manifest.json',
  '/manifest.webmanifest',
  '/assets/aistudio/Meta_AI_meta_ai_logo_cutout_20261120_164130_732b8771.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/favicon.ico',
];

const OFFLINE_FALLBACK_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="theme-color" content="#020617" />
  <title>Meta Ai 2 — Offline</title>
  <style>
    body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;background:#020617;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}
    .card{max-width:340px;width:100%;background:#0f172a;border:1px solid #1e293b;border-radius:24px;padding:24px}
    h1{margin:0 0 8px;font-size:18px}
    p{margin:0 0 18px;font-size:13px;color:#94a3b8;line-height:1.5}
    button{width:100%;min-height:46px;border:0;border-radius:12px;background:#4f46e5;color:#fff;font-size:14px;font-weight:600;cursor:pointer}
  </style>
</head>
<body>
  <div class="card">
    <h1>Meta Ai 2 is offline</h1>
    <p>Reconnect to the internet and tap Retry to resume chatting with Meta Ai 2.</p>
    <button onclick="location.reload()">Retry</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS)).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const oldKeys = keys.filter((key) => key !== CACHE_NAME);
      await Promise.all(oldKeys.map((key) => caches.delete(key)));
      await self.clients.claim();

      if (oldKeys.length > 0) {
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: false,
        });
        await Promise.all(
          windowClients.map((client) =>
            typeof client.navigate === 'function'
              ? client.navigate(client.url).catch(() => undefined)
              : Promise.resolve(undefined),
          ),
        );
      }
    })(),
  );
});

function shouldBypassCache(url) {
  return (
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/api/') ||
    url.searchParams.has('v') ||
    url.searchParams.has('t')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (shouldBypassCache(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response && response.ok) {
            try {
              const html = await response.clone().text();
              // Only cache production HTML offline; never cache Vite dev HTML
              if (!html.includes('/@vite/client')) {
                const cache = await caches.open(CACHE_NAME);
                await cache.put('/', new Response(html, {
                  status: response.status,
                  statusText: response.statusText,
                  headers: response.headers,
                }));
              }
            } catch {
              // Ignore cache write errors
            }
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/');
          if (cached) return cached;
          return new Response(OFFLINE_FALLBACK_HTML, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        }),
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request)),
  );
});
