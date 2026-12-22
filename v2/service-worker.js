// Coquille de l'app seulement (pas les données : celles-ci passent par l'API GitHub,
// avec leur propre repli hors ligne dans github-client.js).
// Le cache d'abord, d'un seul bloc par version : l'app s'ouvre tout de suite, même en salle sans réseau,
// et ne mélange jamais des fichiers de deux versions. La publication (deploy-app.yml) remplace le nom du
// cache par le commit : une nouvelle version s'installe en entier derrière, puis l'app se recharge (main.js).
const CACHE = "sillage-shell-24f0451f71";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/app.css",
  "./css/base.css",
  "./css/forge.css",
  "./css/blocs.css",
  "./css/chrono.css",
  "./css/progres.css",
  "./css/seance.css",
  "./css/semaine.css",
  "./css/today.css",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./js/ctx.js",
  "./js/data/drafts.js",
  "./js/data/github-client.js",
  "./js/data/memory-client.js",
  "./js/data/mock-client.js",
  "./js/data/push.js",
  "./js/data/repo.js",
  "./js/domain/chat.js",
  "./js/domain/dates.js",
  "./js/domain/deeplink.js",
  "./js/domain/forge.js",
  "./js/domain/placement.js",
  "./js/domain/progress.js",
  "./js/domain/proposal.js",
  "./js/domain/saisies.js",
  "./js/domain/session-model.js",
  "./js/domain/adjust.js",
  "./js/domain/block.js",
  "./js/domain/chrono.js",
  "./js/domain/today.js",
  "./js/domain/week-grid.js",
  "./js/domain/week-template.js",
  "./js/main.js",
  "./js/ui/coach.js",
  "./js/ui/common.js",
  "./js/ui/forge.js",
  "./js/ui/adjust.js",
  "./js/ui/blocs.js",
  "./js/ui/cap.js",
  "./js/ui/chrono.js",
  "./js/ui/progres.js",
  "./js/ui/saisies.js",
  "./js/ui/seance.js",
  "./js/ui/semaine.js",
  "./js/ui/session-preview.js",
  "./js/ui/today.js",
  "./js/ui/viewport.js",
];

self.addEventListener("install", (e) => {
  const fresh = SHELL.map((url) => new Request(url, { cache: "reload" }));
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(fresh)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => /^(cap|sillage)-shell-/.test(k) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.pathname.startsWith(new URL("./", self.registration.scope).pathname)) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});

// Notifications (docs/adr/0025) : la charge est notre JSON {title, body, url}, écrit par src/coach/push.py.
self.addEventListener("push", (e) => {
  let p = { title: "Coach", body: "", url: "./" };
  try { if (e.data) p = { ...p, ...e.data.json() }; } catch { /* repli générique */ }
  e.waitUntil(self.registration.showNotification(p.title, { body: p.body, icon: "./icons/icon-192.png", badge: "./icons/icon-192.png", data: { url: p.url || "./" } }));
});
// Un tap ouvre l'écran visé (?go=…) : dans la fenêtre déjà ouverte si elle existe, sinon dans une nouvelle.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.registration.scope));
    if (open) { open.postMessage({ type: "deeplink", url }); return open.focus(); }
    return self.clients.openWindow(url);
  }));
});
