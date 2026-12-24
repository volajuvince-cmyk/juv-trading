/* Hors connexion : toujours la version en ligne d'abord, la dernière copie seulement si le réseau manque. */
const C = "juv-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// toucher une notification ouvre l'application sur le calendrier
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./#calendrier", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((l) => (l[0] ? l[0].focus().then((c) => c.navigate(url)).catch(() => {}) : self.clients.openWindow(url))));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // rien d'externe n'est gardé ici
  e.respondWith(
    fetch(u.href, { cache: "no-cache" }) // toujours vérifier auprès du site : jamais un mélange de deux versions
      .then((r) => { if (r.ok) { const k = r.clone(); caches.open(C).then((c) => c.put(u.pathname, k)); } return r; })
      .catch(() => caches.open(C).then((c) => c.match(u.pathname)).then((r) => r || Response.error()))
  );
});
