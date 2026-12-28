// Keeps the Saved page working without internet. Books themselves are kept by lib/player/offline.ts.
const APP = "voxbook-app";
const AMBIENT = "voxbook-ambient"; // filled by lib/player/offline.ts
const HOME = "/saved";

const filesIn = (text, base, pattern) => [...text.matchAll(pattern)].map((m) => new URL(m[1], base).href);

/** Stores the current Saved page with every file it needs, then drops the files of the version before. */
async function refresh() {
  const cache = await caches.open(APP);
  const page = await fetch(HOME, { cache: "no-store" });
  if (!page.ok || page.redirected) return;
  const html = await page.clone().text();
  const wanted = new Set(filesIn(html, location.origin, /(\/_next\/static\/[^"'\\\s)<>]+)/g));
  const add = async (url) => {
    if (await cache.match(url)) return;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    await cache.put(url, res);
  };
  await Promise.all([...wanted].map(add));
  for (const url of [...wanted].filter((u) => new URL(u).pathname.endsWith(".css"))) {
    const css = await (await cache.match(url)).text();
    const fonts = filesIn(css, url, /url\(["']?([^"')]+)["']?\)/g).filter((u) => u.startsWith(location.origin));
    fonts.forEach((u) => wanted.add(u));
    await Promise.all(fonts.map(add));
  }
  // The page goes in last, so a download that breaks off never leaves it without its files.
  await cache.put(HOME, page);
  for (const req of await cache.keys()) {
    if (new URL(req.url).pathname !== HOME && !wanted.has(req.url)) await cache.delete(req);
  }
}

self.addEventListener("install", (e) => e.waitUntil(refresh().then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  if (e.data === "refresh") e.waitUntil(refresh().catch(() => {}));
});

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.mode === "navigate") {
    e.respondWith(
      url.pathname === HOME
        ? caches.match(HOME, { cacheName: APP }).then((page) => page ?? fetch(request))
        : fetch(request).catch(() => Response.redirect(HOME)), // no internet: show what is on the device
    );
  } else if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(caches.match(request.url, { cacheName: APP }).then((file) => file ?? fetch(request)));
  } else if (url.pathname.startsWith("/ambient/")) {
    e.respondWith(caches.match(request.url, { cacheName: AMBIENT }).then((file) => file ?? fetch(request)));
  }
});
