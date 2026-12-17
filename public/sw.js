/* Spora service worker - read-only offline.
   App shell: network first, cache fallback (a deploy is visible on the next load).
   GET /api/*: network first; when offline, the last answer with X-Spora-Cache: 1 so the app shows "offline".
   Photos: cache first (a photo never changes; its uid is new for every upload).
   Writes are never queued here (Phase 2) - an offline save fails loudly instead. */

const SHELL = 'spora-shell-v2';
const API = 'spora-api';
const PHOTOS = 'spora-photos-v1';
const SHELL_FILES = ['/', '/style.css', '/js/app.js', '/js/i18n.js', '/js/ui.js', '/js/shelf.js', '/js/item.js', '/js/catalog.js',
  '/js/inventory.js', '/js/labels.js', '/js/settings.js', '/js/qr.js', '/favicon.svg', '/manifest.webmanifest', '/icon-192.png'];
const NO_CACHE = /^\/api\/(login|logout|backup|export\/)/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => ![SHELL, API, PHOTOS].includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function stamped(res) {
  const h = new Headers(res.headers);
  h.set('X-Spora-Cache', '1');
  return res.blob().then((b) => new Response(b, { status: res.status, statusText: res.statusText, headers: h }));
}

async function apiGet(req) {
  const cache = await caches.open(API);
  try {
    const res = await fetch(req);
    if (res.ok) {
      const copy = res.clone();
      const h = new Headers(copy.headers);
      h.set('X-Spora-Cached-At', String(Date.now()));
      copy.blob().then((b) => cache.put(req, new Response(b, { status: 200, headers: h }))).catch(() => {});
    }
    return res;
  } catch (err) {
    const hit = await cache.match(req);
    if (hit) return stamped(hit);
    // offline and never seen: only /api/me can be answered (so the cached app opens)
    if (new URL(req.url).pathname === '/api/me' && (await cache.match('/api/bootstrap'))) {
      return new Response('{"ok":true,"offline":true}', { status: 200, headers: { 'Content-Type': 'application/json', 'X-Spora-Cache': '1' } });
    }
    return new Response('{"error":"offline","code":"net"}', { status: 503, headers: { 'Content-Type': 'application/json', 'X-Spora-Cache': '1' } });
  }
}

async function shell(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req.mode === 'navigate' ? '/' : req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await cache.match(req.mode === 'navigate' ? '/' : req);
    return hit || Response.error();
  }
}

async function photo(req) {
  const cache = await caches.open(PHOTOS);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    if (NO_CACHE.test(url.pathname)) return;
    e.respondWith(apiGet(req));
  } else if (url.pathname.startsWith('/photos/')) {
    e.respondWith(photo(req));
  } else {
    e.respondWith(shell(req));
  }
});
