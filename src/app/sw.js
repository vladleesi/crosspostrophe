// Keeps the page usable without a network. The whole app is one file, so versions can never mix.
const CACHE = 'crosspostrophe-%VERSION%';
const FILES = ['./', './icon.svg', './manifest.webmanifest'];

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys()
        .then(names => Promise.all(names.filter(name => name.startsWith('crosspostrophe-') && name !== CACHE).map(name => caches.delete(name))))
        .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);
    const scope = new URL(self.registration.scope);
    if (request.method !== 'GET' || url.origin !== scope.origin) return;
    const isPage = request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html');
    if (!isPage && !FILES.slice(1).some(file => new URL(file, scope).pathname === url.pathname)) return;
    // Stored first, so the page opens at once. The browser looks for a new worker on every visit by itself.
    event.respondWith(caches.open(CACHE).then(cache => cache.match(isPage ? './' : request)).then(stored => stored || fetch(request)));
});
