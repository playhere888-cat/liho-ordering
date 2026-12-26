/* GARAGE HUNT service worker v10.
   Update strategy (never stuck on an old version):
   - HTML / navigation: network-first, cache only as offline fallback.
   - assets.js + icons + manifest: stale-while-revalidate.
   - API / websocket / cross-origin: never cached.
   Bump CACHE on every release; old caches are deleted on activate. */
const CACHE = "garage-hunt-v10";
const CORE = ["./", "./manifest.webmanifest", "./icons/icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.includes("/api/")) return;

  const isNav = e.request.mode === "navigate" || url.pathname.endsWith("/") ||
    url.pathname.endsWith("index.html");
  if (isNav) {
    // network-first so a new deploy shows up immediately
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("./", copy));
          return res;
        })
        .catch(() => caches.match("./"))
    );
    return;
  }
  // stale-while-revalidate for static assets (assets.js, icons, manifest)
  e.respondWith(
    caches.match(e.request).then((hit) => {
      const refresh = fetch(e.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || refresh;
    })
  );
});
