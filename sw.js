/* Hors connexion : toujours la version en ligne d'abord, la dernière copie seulement si le réseau manque. */
const C = "juv-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // rien d'externe n'est gardé ici
  e.respondWith(
    fetch(u.href, { cache: "no-cache" }) // toujours vérifier auprès du site : jamais un mélange de deux versions
      .then((r) => { if (r.ok) { const k = r.clone(); caches.open(C).then((c) => c.put(u.pathname, k)); } return r; })
      .catch(() => caches.open(C).then((c) => c.match(u.pathname)).then((r) => r || Response.error()))
  );
});
