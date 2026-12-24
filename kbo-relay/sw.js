/* 야구 문자중계 PWA 서비스 워커
 * - data/status.json : network-first (최신 공식 취소 정보 우선, 실패 시 캐시 → 안전한 빈 기본값)
 * - 정적 자산(icons/manifest 등) : cache-first
 * - 페이지 이동(index.html) : 캐시 우선 + 백그라운드 갱신(stale-while-revalidate)
 */
const CACHE_VERSION = "v2";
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
      .then((cache) => cache.addAll(PRECACHE_URLS))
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
    event.respondWith(staleWhileRevalidate(event, request, "./index.html"));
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

/* 페이지 이동: 캐시를 바로 보여주고 네트워크 응답으로 뒤에서 갱신 */
async function staleWhileRevalidate(event, request, fallbackUrl) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request)
    .then(async (response) => {
      if (response && response.ok) {
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  const fallback = await cache.match(fallbackUrl);
  return fallback || Response.error();
}
