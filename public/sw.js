const SHELL = "agrosmart-shell-v3";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((cache) => cache.addAll(["/", "/map", "/admin", "/manifest.webmanifest", "/favicon.svg"]).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== SHELL).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(SHELL);
    try {
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    } catch {
      const saved = await cache.match(request);
      if (saved) return saved;
      if (request.mode === "navigate") {
        return (await cache.match("/map")) || (await cache.match("/")) || new Response("Отвори веднъж с интернет, за да се запази приложението на телефона.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
      return new Response("", { status: 503 });
    }
  })());
});
