const CACHE_NAME = "grosir-pos-shell-v2";
const SHELL_ASSETS = ["/manifest.json", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Jangan pernah cache endpoint /api/* agar Sync Engine & IndexedDB memegang kendali data
  if (url.pathname.startsWith("/api/")) return;

  // Asset statis Next.js: Cache-First
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/icon.svg" ||
    url.pathname === "/manifest.json"
  ) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Navigasi halaman HTML: Network-First dengan fallback cache aman hanya untuk /pos
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (
            url.pathname === "/pos" &&
            res.ok &&
            !res.redirected &&
            res.type === "basic"
          ) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => {
          const fallbackPromise =
            url.pathname === "/pos"
              ? caches.match("/pos")
              : Promise.resolve(undefined);
          return fallbackPromise.then(
            (cached) =>
              cached ||
              new Response(
                "<!doctype html><html><body><h1>Mode Offline</h1><p>Halaman ini memerlukan koneksi internet.</p></body></html>",
                {
                  status: 503,
                  headers: { "Content-Type": "text/html; charset=utf-8" },
                },
              ),
          );
        }),
    );
  }
});
