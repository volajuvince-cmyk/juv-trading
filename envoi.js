/* Mes vidéos d'étude sur tous mes appareils : elles passent par MON dépôt GitHub privé, comme le journal (sync.js).
   Chaque vidéo a sa propre branche « video-… », découpée en morceaux : le journal reste léger, et la retirer enlève sa branche.
   La branche n'est créée qu'à la fin : un autre appareil ne voit jamais une vidéo à moitié envoyée. */
"use strict";

const VS = { far: null, at: 0, up: null, down: null, err: "", busy: false };
const VS_PART = 8 * 1024 * 1024, VS_MAX = 500e6, VS_ALL = 3e9; // morceau, plus grosse vidéo, total dans le dépôt
const vsLoc = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("juvvid." + k)) || d; } catch (e) { return d; } }, set: (k, v) => { try { v == null ? localStorage.removeItem("juvvid." + k) : localStorage.setItem("juvvid." + k, JSON.stringify(v)); } catch (e) { /* stockage plein */ } } };
const vsId = (id) => /^[a-z0-9]{6,40}$/i.test(id);
const vsVids = () => getEtudes().flatMap((e) => (e.vids || []).filter((v) => v.size && vsId(v.id)));
const vsB64 = (b) => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result).split(",")[1] || ""); f.onerror = () => rej(f.error); f.readAsDataURL(b); });
async function vsPost(path, body) {
  const r = await gh(path, { method: "POST", body: JSON.stringify(body) });
  if (r.ok) return r.json();
  const m = (await r.json().catch(() => ({}))).message || "", e = new Error(r.status === 403 || r.status === 429 ? "GitHub demande d'attendre un peu" : r.status === 401 ? "clé refusée ou expirée" : `GitHub répond ${r.status}`);
  e.code = r.status; e.msg = m; throw e;
}
/* une coupure de quelques secondes ne doit pas arrêter l'envoi */
async function vsTry(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) { if (i >= 3 || (e.code && e.code < 500)) throw e; await new Promise((r) => setTimeout(r, 2000 * 2 ** i)); }
  }
}
/* les autres navigateurs de cet ordinateur voient aussi ce qui est parti */
function vsNote() { if (!SERVED || !VS.far) return; const l = vsVids().map((v) => v.id).filter((id) => VS.far.has(id)).sort(); if (JSON.stringify(l) !== JSON.stringify(DB.get("vidFar", []))) DB.set("vidFar", l); }
/* vidéos déjà dans le dépôt privé */
async function vsFar(max = 0) {
  if (!syncOn()) return null;
  if (VS.far && Date.now() - VS.at < max) return VS.far;
  const s = new Set();
  for (let p = 1; p < 20; p++) {
    const r = await gh(`/git/matching-refs/heads/video-?per_page=100&page=${p}`); if (!r.ok) throw new Error("dépôt privé injoignable");
    const l = await r.json(); l.forEach((x) => s.add(x.ref.replace("refs/heads/video-", ""))); if (l.length < 100) break;
  }
  VS.far = s; VS.at = Date.now(); return s;
}
/* le fichier entier est-il ici ? renvoie de quoi lire un morceau, ou null */
async function vsHere(v) {
  const b = await VDB.get(v.id).catch(() => null);
  if (b && b.size === v.size) return async (a, z) => b.slice(a, z);
  let l = VX.list; if (!l || l[v.id] !== v.size) l = await vidList(); // elle vient peut-être d'être rangée
  if (!l || l[v.id] !== v.size) return null;
  return async (a, z) => { const r = await fetch(`/api/video/${v.id}`, { headers: { Range: `bytes=${a}-${z - 1}` } }); if (r.status !== 206) throw new Error("lecture impossible"); return r.blob(); };
}
async function vsUp(v, read) {
  let part = vsLoc.get("part", null); // un envoi interrompu reprend où il en était
  if (!part || part.id !== v.id || part.size !== v.size) part = { id: v.id, size: v.size, shas: [] };
  const n = Math.ceil(v.size / VS_PART);
  VS.up = { id: v.id, p: part.shas.length / n }; vsShow();
  for (let i = part.shas.length; i < n; i++) {
    const z = Math.min(v.size, (i + 1) * VS_PART), b = await read(i * VS_PART, z);
    if (b.size !== z - i * VS_PART) throw new Error("fichier incomplet");
    const content = await vsB64(b);
    part.shas.push((await vsTry(() => vsPost("/git/blobs", { content, encoding: "base64" }))).sha);
    vsLoc.set("part", part); VS.up.p = (i + 1) / n; vsShow();
    if (!syncOn() || !vsVids().some((x) => x.id === v.id)) throw new Error("envoi arrêté"); // retirée pendant l'envoi
  }
  try {
    const tree = await vsPost("/git/trees", { tree: part.shas.map((sha, i) => ({ path: String(i).padStart(4, "0"), mode: "100644", type: "blob", sha })) });
    const c = await vsPost("/git/commits", { message: "Video", tree: tree.sha, parents: [] });
    await vsPost("/git/refs", { ref: `refs/heads/video-${v.id}`, sha: c.sha }).catch((e) => { if (!/already exists/i.test(e.msg || "")) throw e; });
  } catch (e) { if (e.code === 422 || e.code === 404) vsLoc.set("part", null); throw e; } // morceaux oubliés par GitHub : on recommencera
  vsLoc.set("part", null); if (VS.far) VS.far.add(v.id); vsNote();
}
/* envoie ce qui manque, une vidéo à la fois ; appelé après chaque synchronisation */
async function vidSync() {
  if (!syncOn() || VS.busy) return;
  VS.busy = true;
  const run = async () => {
    const far = await vsFar(), vus = new Set(); let echec = null; vsNote();
    // les retraits demandés sans connexion
    for (const id of vsLoc.get("del", [])) await vsFarDel(id);
    const c = navigator.connection, cell = c && (c.type === "cellular" || c.saveData); // pas d'envoi lourd sur les données mobiles
    for (let v; !cell && (v = vsVids().find((x) => !vus.has(x.id))); ) { // relu à chaque tour : une vidéo a pu s'ajouter pendant l'envoi
      vus.add(v.id);
      if (far.has(v.id) || v.size > VS_MAX || (VX.rec && VX.rec.id === v.id) || vsLoc.get("del", []).includes(v.id)) continue;
      if (vsVids().filter((x) => far.has(x.id)).reduce((a, x) => a + x.size, 0) + v.size > VS_ALL) { VS.err = "ton dépôt privé est presque plein, retire d'anciennes vidéos"; continue; }
      const read = await vsHere(v); if (!read) continue;
      try { await vsUp(v, read); } catch (e) { if (/fetch/i.test(e.message) || [401, 403, 429].includes(e.code)) throw e; if (e.message !== "envoi arrêté") echec = e; } // celle-ci bloque : les autres partent quand même
      VS.up = null; vsShow();
    }
    if (echec) throw echec;
  };
  try {
    VS.err = "";
    if (navigator.locks) await navigator.locks.request("juv-videos", { ifAvailable: true }, (l) => (l ? run() : null)); else await run(); // deux onglets n'envoient pas la même vidéo
  } catch (e) { VS.err = /fetch/i.test(e.message) ? "pas de connexion" : e.message === "envoi arrêté" ? "" : e.message; }
  VS.up = null; VS.busy = false; vsShow();
  clearTimeout(VS.tm); if (VS.err) VS.tm = setTimeout(vidSync, 60000); // on réessaie, même page cachée
}
/* télécharge une vidéo et la garde sur cet appareil */
async function vsDown(v) {
  if (VS.down) return;
  VS.down = { id: v.id, p: 0 }; vsShow();
  try {
    const r = await gh(`/git/trees/video-${v.id}`); if (!r.ok) throw new Error(r.status === 404 ? "elle n'est pas dans ton dépôt" : "dépôt privé injoignable");
    const T = (await r.json()).tree.sort((a, b) => a.path.localeCompare(b.path)), parts = []; let got = 0;
    for (const t of T) {
      const b = await gh(`/git/blobs/${t.sha}`, { headers: { Accept: "application/vnd.github.raw+json" } }); if (!b.ok) throw new Error("téléchargement interrompu");
      const x = await b.blob(); parts.push(x); got += x.size; VS.down.p = got / v.size; vsShow();
    }
    if (got !== v.size) throw new Error("vidéo incomplète");
    const blob = new Blob(parts, { type: { webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska" }[v.ext] || "video/mp4" });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    try { await VDB.put(v.id, blob); } catch (e) { toast("Plus assez de place ici : la vidéo se lit maintenant, mais ne sera pas gardée.", 6000); }
    VX.urls[v.id] = URL.createObjectURL(blob);
  } catch (e) { toast("Vidéo non téléchargée : " + (/fetch/i.test(e.message) ? "pas de connexion" : e.message) + ".", 6000); }
  VS.down = null;
  const p = document.querySelector(`#et [data-vid="${CSS.escape(v.id)}"]`); if (p) etPlayers(document.getElementById("et"), v.id); acPlay(v.id);
}
async function vsFarDel(id) {
  const q = new Set(vsLoc.get("del", [])); q.add(id); vsLoc.set("del", [...q]);
  if (!syncOn()) return;
  try { const r = await gh(`/git/refs/heads/video-${id}`, { method: "DELETE" }); if (r.ok || r.status === 404 || r.status === 422) { q.delete(id); vsLoc.set("del", [...q]); if (VS.far) VS.far.delete(id); } } catch (e) { /* réessayé à la prochaine synchronisation */ }
}
/* où en est cette vidéo, sous le lecteur ou à sa place */
function vsState(v, here) {
  if (VS.down && VS.down.id === v.id) return `Téléchargement : ${Math.round(VS.down.p * 100)} %`;
  if (!syncOn() && here && SERVED) return DB.get("vidFar", []).includes(v.id) ? "Disponible sur tous tes appareils" : `Pas encore sur ton téléphone. ${syncable() ? "La synchronisation n'est pas activée dans ce navigateur : active-la dans l'onglet Journal, ou ouvre aussi l'application dans le navigateur où elle l'est." : "Elle partira depuis l'ordinateur."}`;
  if (mbIs()) return here ? "Cette vidéo reste sur cet appareil" : "Cette vidéo est sur l'appareil où tu l'as enregistrée.";
  if (!syncOn()) return here ? "" : "Cette vidéo est sur l'appareil où tu l'as enregistrée. Active la synchronisation dans l'onglet Journal, sur tes deux appareils, pour la voir ici.";
  if (VS.up && VS.up.id === v.id) return `Envoi vers tes autres appareils : ${Math.round(VS.up.p * 100)} %. Garde l'application ouverte.`;
  if (VS.far && VS.far.has(v.id)) return here ? "Disponible sur tous tes appareils" : "";
  if (v.size > VS_MAX) return here ? "Trop lourde pour tes autres appareils (500 Mo maximum)" : "Cette vidéo dépasse 500 Mo : elle reste sur l'appareil où tu l'as enregistrée.";
  if (!VS.far && !VS.err) return here ? "" : "Je cherche la vidéo…";
  if (VS.err) return `${here ? "Pas encore envoyée" : "Vidéo pas disponible"} : ${VS.err}.`;
  return here ? "Bientôt envoyée vers tes autres appareils" : "Cette vidéo n'est pas encore arrivée. Ouvre l'application sur l'appareil où tu l'as enregistrée et laisse-la ouverte quelques minutes.";
}
function vsShow() {
  document.querySelectorAll("#et [data-vs]").forEach((el) => {
    const v = vsVids().find((x) => x.id === el.dataset.vs); if (!v) return;
    const here = el.dataset.here === "1", far = VS.far && VS.far.has(v.id), load = VS.down && VS.down.id === v.id;
    if (!here && far && !load) { if (!el.querySelector("button")) el.innerHTML = `<button type="button" class="btn red" data-vget="${esc(v.id)}">${svg("play")}<span>Voir la vidéo (${vSize(v.size)})</span></button>`; return; }
    const t = vsState(v, here); if (el.textContent !== t) el.textContent = t;
  });
}
document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("[data-vget]"); if (!b) return; const v = vsVids().find((x) => x.id === b.dataset.vget); if (v) vsDown(v); });
