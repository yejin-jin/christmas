/* 다이어트 수첩 PWA 서비스 워커
 * - 페이지 이동: 네트워크 우선, 실패하면 캐시(index.html)
 * - 정적 자산(아이콘·manifest 등): 캐시 우선
 */
const CACHE_VERSION = "v1";
const CACHE_NAME = `diet-note-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map(async (u) => {
            try {
              const res = await fetch(u, { cache: "reload" });
              if (res && res.ok) await cache.put(u, res.clone());
            } catch (_) {}
          })
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("diet-note-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request, "./index.html"));
    return;
  }

  event.respondWith(cacheFirst(request));
});

/* 정적 자산: 캐시 우선, 없으면 네트워크에서 받아 캐시에 저장 */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === "basic") {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (_) {
    return Response.error();
  }
}

/* 페이지 이동: 네트워크 우선, 실패하면 캐시 */
async function networkFirstPage(request, fallbackUrl) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request, { cache: "no-store" });
    if (response && response.ok) {
      await cache.put(request, response.clone());
      await cache.put(fallbackUrl, response.clone());
    }
    return response;
  } catch (_) {
    const cached =
      (await cache.match(request, { ignoreSearch: true })) ||
      (await cache.match(fallbackUrl, { ignoreSearch: true }));
    if (cached) return cached;
    return new Response("offline", { status: 503 });
  }
}
