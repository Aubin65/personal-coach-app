// App-shell cache only — never caches data. All coaching data comes from
// the GitHub API at request time (see app.js); caching that would risk
// showing stale training/health data, which matters a lot more here than
// offline access does. Bump CACHE_NAME on EVERY shell file change (even a
// CSS/JS-only edit) — the browser only checks for a new service worker by
// byte-comparing this file against the installed one, so if this file's
// bytes don't change, no update is ever detected and clients stay on the
// old cached shell indefinitely, however much app.js/style.css changed.
const CACHE_NAME = "coach-shell-v128";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./js/main.js",
  "./js/nav.js",
  "./js/github-api.js",
  "./js/markdown.js",
  "./js/voice-input.js",
  "./js/date-utils.js",
  "./js/block-goals.js",
  "./js/plan-overview.js",
  "./js/training-index.js",
  "./js/session-types.js",
  "./js/credo.js",
  "./js/session-icons.js",
  "./js/proposal-refine.js",
  "./js/system-status.js",
  "./js/offline-queue.js",
  "./js/sheet.js",
  "./js/add-sheet.js",
  "./js/today-data-check.js",
  "./js/stiffness.js",
  "./js/data-paths.js",
  "./js/club-training.js",
  "./js/views/forge-bloc.js",
  "./js/exercise-stats.js",
  "./js/exercise-sheet.js",
  "./js/rpe-sheet.js",
  "./js/second-session.js",
  "./js/week-team.js",
  "./js/weekly-review.js",
  "./js/deeplink.js",
  "./js/lockscreen.js",
  "./js/forge-notes.js",
  "./js/sync-status.js",
  "./js/push-notifications.js",
  "./js/views/today.js",
  "./js/views/week.js",
  "./js/views/block-view.js",
  "./js/views/activity.js",
  "./js/views/activity-fmt.js",
  "./js/views/activity-chart.js",
  "./js/views/inbody.js",
  "./js/text-drafts.js",
  "./js/session/session-draft.js",
  "./js/primer.js",
  "./js/mental.js",
  "./js/views/touches.js",
  "./js/touches/touches-data.js",
  "./js/sleep-chart.js",
  "./js/cardio.js",
  "./js/fv-profile.js",
  "./js/views/fv-test.js",
  "./js/proposal-overview.js",
  "./js/forge-proposal.js",
  "./js/match-feel.js",
  "./js/match-teams.js",
  "./js/theme.js",
  "./js/summary-watch.js",
  "./js/views/settings.js",
  "./js/views/forge.js",
  "./js/views/data.js",
  "./js/views/data-viz.js",
  "./js/views/calendar.js",
  "./js/views/chat.js",
  "./js/views/write-note.js",
  "./js/views/adjust-week.js",
  "./js/views/pain.js",
  "./js/session/session-state.js",
  "./js/session/session-model.js",
  "./js/session/session-render.js",
  "./js/session/session-timer.js",
  "./js/session/session-exec.js",
  "./js/session/session-form.js",
  "./js/session/session-live.js",
  "./js/session/session-overview.js",
  "./js/session/set-events.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    // cache: "reload" — sans ça, addAll passe par le cache HTTP du
    // navigateur (GitHub Pages : max-age=600) et une nouvelle version peut
    // figer un ancien index.html / JS jusqu'au prochain bump (ADR-0082).
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES.map((f) => new Request(f, { cache: "reload" }))))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && !k.startsWith("coach-data")).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Never intercept API calls (GitHub, etc.) — always go to the network so
  // data is never served stale from cache.
  if (url.origin !== self.location.origin) return;

  // Une navigation avec query (?go=…, docs/adr/0120) doit retomber sur le
  // shell en cache, y compris hors-ligne.
  const options = event.request.mode === "navigate" ? { ignoreSearch: true } : undefined;
  event.respondWith(
    caches.match(event.request, options).then((cached) => cached || fetch(event.request))
  );
});

// Web Push (VAPID, see docs/adr/0025) — the payload is our own JSON
// {title, body, url}, written by src/coach/push.py. Falls back to a
// generic notification if the payload can't be parsed (a push service is
// allowed to deliver an empty "wake up and check" ping) rather than
// dropping the event silently.
self.addEventListener("push", (event) => {
  let payload = { title: "Coach", body: "" };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch (_) { /* keep the generic fallback */ }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "./icons/icon-192.png",
      badge: "./icons/icon-192.png",
      data: { url: payload.url || "./" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data && event.notification.data.url || "./", self.location.href).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((c) => c.url.startsWith(self.location.origin));
      if (existing) {
        existing.postMessage({ type: "deeplink", url });
        return existing.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
