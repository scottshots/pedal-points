/* Pedal Points offline helper.
   1. Keeps a copy of the map tiles you've already seen, so the ride map still shows streets on a weak
      signal or in battery saver mode.
   2. Keeps a copy of the app page itself. The app always loads fresh when there's a signal; the saved
      copy is only used when the phone is offline, so the app can still open and track a ride. */
const CACHE = "pp-map-v1", SHELL = "pp-app-v1", MAX_TILES = 1200;
let puts = 0;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

/* Tiles, fonts, icons and the map library never change at the same address: use the saved copy first. */
const keep = u => (u.hostname === "tiles.openfreemap.org" && /\/(planet|natural_earth)\/[^/]+\/\d+\/\d+\/\d+|\/fonts\/|\/sprites\//.test(u.pathname))
  || (u.hostname === "cdnjs.cloudflare.com" && u.pathname.includes("/maplibre-gl/"));
/* The map style and tile index can change: get a fresh copy, fall back to the saved one offline. */
const fresh = u => u.hostname === "tiles.openfreemap.org";

async function trim() {
  const c = await caches.open(CACHE), keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
}

async function cacheFirst(req) {
  const c = await caches.open(CACHE), hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) { c.put(req, res.clone()); if (++puts % 50 === 0) trim(); }
  return res;
}

async function networkFirst(req) {
  const c = await caches.open(CACHE);
  try { const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res; }
  catch (e) { const hit = await c.match(req); if (hit) return hit; throw e; }
}

/* The app page (and its offline fallback): always try the network, fall back to the saved copy. */
const shell = u => u.origin === self.location.origin && /^\/app\/(index\.html)?$/.test(u.pathname);
async function shellFirst(req) {
  const c = await caches.open(SHELL), key = new URL("./", self.location).href;
  try {
    const res = await fetch(req);
    if (res.ok && res.type === "basic") c.put(key, res.clone());
    return res;
  } catch (e) { const hit = await c.match(key); if (hit) return hit; throw e; }
}

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  let u; try { u = new URL(e.request.url); } catch (x) { return; }
  if (shell(u)) e.respondWith(shellFirst(e.request));
  else if (keep(u)) e.respondWith(cacheFirst(e.request));
  else if (fresh(u)) e.respondWith(networkFirst(e.request));
});
