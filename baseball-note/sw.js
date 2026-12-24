/* 야구 문자중계 PWA 서비스 워커
 * - data/status.json : network-first (최신 공식 취소 정보 우선, 실패 시 캐시 → 안전한 빈 기본값)
 * - 정적 자산(icons/manifest 등) : cache-first
 * - 페이지 이동(index.html) : network-first (실패 시 캐시 폴백)
 */
const CACHE_VERSION = "v11";
const CACHE_NAME = `kbo-relay-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./data/status.json",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

const STATUS_PATH_SUFFIX = "/data/status.json";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map(async (u) => {
            const res = await fetch(u, { cache: "reload" });
            if (res && res.ok) await cache.put(u, res.clone());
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
            .filter((key) => key.startsWith("kbo-relay-") && key !== CACHE_NAME)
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
  if (url.origin !== self.location.origin) return; // 외부 링크(네이버 스포츠·KBO 등)는 그대로 통과

  if (url.pathname.endsWith(STATUS_PATH_SUFFIX)) {
    event.respondWith(networkFirstStatus(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request, "./index.html"));
    return;
  }

  event.respondWith(cacheFirst(request));
});

/* data/status.json: 네트워크 우선, 실패하면 캐시, 캐시도 없으면 빈 취소 목록 */
async function networkFirstStatus(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    if (response) return response;
    throw new Error("empty response");
  } catch (_) {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ cancellations: {} }), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" }
    });
  }
}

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
    const cached = (await cache.match(request, { ignoreSearch: true })) || (await cache.match(fallbackUrl, { ignoreSearch: true }));
    if (cached) return cached;
    return new Response("offline", { status: 503 });
  }
}
