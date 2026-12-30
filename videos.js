/* Vidéos d'étude : enregistrement de l'écran et rangement.
   Version ordinateur : le fichier va dans donnees/etudes/. En ligne ou sur téléphone : il reste dans ce navigateur.
   Avec la synchronisation, elle part aussi dans ton dépôt privé pour tes autres appareils (envoi.js). */
"use strict";

const VX = { list: null, urls: {}, rec: null };
const vTime = (s) => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = (n) => String(n).padStart(2, "0"); return `${h ? h + ":" + p(m) : m}:${p(s % 60)}`; };
const vSize = (b) => (b > 1e9 ? `${fmtNum(b / 1e9, 1)} Go` : `${Math.max(1, Math.round(b / 1e6))} Mo`);

/* ── navigateur ── */
const VDB = (() => {
  let p = null;
  const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open("juvVideos" + NSDB, 1); r.onupgradeneeded = () => r.result.createObjectStore("v"); r.onsuccess = () => res(r.result); r.onerror = () => { p = null; rej(r.error); }; }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction("v", mode), r = fn(t.objectStore("v")); t.oncomplete = () => res(r.result); t.onerror = t.onabort = () => rej(t.error); }); };
  return { put: (id, b) => tx("readwrite", (s) => s.put(b, id)), get: (id) => tx("readonly", (s) => s.get(id)), del: (id) => tx("readwrite", (s) => s.delete(id)) };
})();

/* ── dossier du projet : liste des vidéos, ou null si ce serveur ne sait pas (encore) les ranger ── */
async function vidList() {
  if (!SERVED) return null;
  try { const r = await fetch("/api/videos", { cache: "no-store" }); VX.list = r.ok ? (await r.json()).videos : null; } catch (e) { VX.list = null; }
  return VX.list;
}
async function vidPut(id, ext, at, blob) {
  let err;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`/api/video/${id}?ext=${ext}&at=${at}`, { method: "PUT", body: blob });
      if (r.ok) return;
      err = new Error((await r.json().catch(() => ({}))).error || "refusé");
    } catch (e) { err = e; }
    await new Promise((s) => setTimeout(s, 700 * (i + 1)));
  }
  throw err;
}
/* écrit au fur et à mesure : si la page se ferme pendant un enregistrement, ce qui est déjà dans le dossier reste */
async function vidWriter(id, ext) {
  const srv = !!(await vidList()), all = []; let at = 0, bad = null, q = Promise.resolve();
  if (!srv && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  return {
    add(b) { all.push(b); if (srv) q = q.then(async () => { if (bad) return; try { await vidPut(id, ext, at, b); at += b.size; } catch (e) { bad = e; } }); },
    async end(type) {
      await q;
      const blob = new Blob(all, { type });
      if (!srv || bad) await VDB.put(id, blob); // dossier injoignable : la vidéo entière reste dans le navigateur
      return { size: blob.size, dossier: srv && !bad, blob };
    },
  };
}
async function vidImport(id, file, onP) {
  const ext = ((file.name.match(/\.(webm|mp4|mov|m4v|mkv)$/i) || [])[1] || (/webm/.test(file.type) ? "webm" : "mp4")).toLowerCase();
  if (await vidList()) {
    const S = 16 * 1024 * 1024;
    for (let at = 0; at < file.size; at += S) { await vidPut(id, ext, at, file.slice(at, at + S)); onP(Math.min(1, (at + S) / file.size)); }
  } else await VDB.put(id, file);
  return { ext, size: file.size };
}
async function vidUrl(id) {
  if (VX.urls[id]) return VX.urls[id];
  const b = await VDB.get(id).catch(() => null); // d'abord ici : si le dossier a lâché en route, il n'a qu'un morceau
  if (b) return (VX.urls[id] = URL.createObjectURL(b));
  const l = await vidList();
  return l && l[id] ? `/api/video/${id}` : null;
}
/* vrai si tout est effacé */
async function vidDel(id) {
  if (VX.urls[id]) { URL.revokeObjectURL(VX.urls[id]); delete VX.urls[id]; }
  await VDB.del(id).catch(() => {});
  if (syncOn()) await vsFarDel(id);
  const l = await vidList();
  if (!l || !l[id]) return true;
  try { return (await fetch(`/api/video/${id}`, { method: "DELETE" })).ok; } catch (e) { return false; }
}
/* un enregistrement fait par le navigateur n'écrit pas sa durée : on la fait calculer, sinon on ne peut pas avancer dedans */
function vidFix(v) {
  return new Promise((res) => {
    if (isFinite(v.duration)) return res(v.duration);
    const end = () => { if (!isFinite(v.duration)) return; v.removeEventListener("durationchange", end); clearTimeout(tm); v.currentTime = 0; res(v.duration); };
    const tm = setTimeout(() => { v.removeEventListener("durationchange", end); res(0); }, 8000);
    v.addEventListener("durationchange", end); v.currentTime = 1e7;
  });
}
/* durée et image d'aperçu */
function vidMeta(url, max = 20000) {
  return new Promise((res) => {
    const v = document.createElement("video"), done = (o) => { clearTimeout(tm); v.removeAttribute("src"); v.load(); res(o); }, tm = setTimeout(() => done({ dur: 0, img: null }), max);
    v.muted = true; v.preload = "auto"; v.src = url;
    v.onerror = () => done({ dur: 0, img: null, bad: true });
    v.onloadeddata = async () => {
      v.onloadeddata = null;
      const dur = await vidFix(v);
      v.onseeked = () => {
        if (dur > 1 && v.currentTime < 0.1) return; // retour au début, pas encore l'image voulue
        let img = null;
        try { const k = Math.min(1, 640 / v.videoWidth), c = document.createElement("canvas"); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext("2d").drawImage(v, 0, 0, c.width, c.height); img = c.toDataURL("image/jpeg", 0.75); } catch (e) { /* pas d'aperçu */ }
        done({ dur, img });
      };
      v.currentTime = dur > 1 ? dur * 0.4 : 0.01;
    };
  });
}

/* ───────── enregistrement de l'écran ───────── */
const recCan = () => !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && window.MediaRecorder) && !/Android|iPhone|iPad/i.test(navigator.userAgent); // les téléphones ne le permettent pas
const recPane = () => /\bClaude\//.test(navigator.userAgent); // la fenêtre intégrée de Claude refuse tout partage d'écran
const recSecs = () => { const r = VX.rec; return r ? (r.ms + (r.since ? Date.now() - r.since : 0)) / 1000 : 0; };
async function recStart(etId, voix) {
  if (VX.rec) { toast("Un enregistrement est déjà en cours."); return; }
  if (!recCan()) { toast("Ce navigateur ne peut pas enregistrer l'écran. Utilise Chrome ou Edge sur ton ordinateur."); return; }
  if (recPane()) { recHelp(); return; }
  let scr, mic = null; const t0 = Date.now();
  try { scr = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 } }, audio: false }); }
  catch (e) {
    if (e.name === "NotAllowedError" && Date.now() - t0 > 800) toast("Partage d'écran annulé."); else recHelp(); // un refus immédiat vient du navigateur, pas de toi
    return;
  }
  if (voix) { try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { toast("Micro refusé : j'enregistre l'écran sans ta voix.", 5000); } }
  const stop = () => [scr, mic].forEach((s) => s && s.getTracks().forEach((t) => t.stop()));
  try {
    const type = (mic ? ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus"] : ["video/webm;codecs=vp9", "video/webm;codecs=vp8"]).concat("video/webm", "video/mp4").find((t) => MediaRecorder.isTypeSupported(t)), ext = /mp4/.test(type) ? "mp4" : "webm";
    const id = uid(), w = await vidWriter(id, ext), mr = new MediaRecorder(new MediaStream([...scr.getVideoTracks(), ...(mic ? mic.getAudioTracks() : [])]), { mimeType: type, videoBitsPerSecond: 1800000, audioBitsPerSecond: 64000 });
    const r = (VX.rec = { id, etId, ext, mr, w, stop, type, ms: 0, since: Date.now(), marks: [], voix: !!mic });
    mr.ondataavailable = (e) => { if (e.data && e.data.size) w.add(e.data); };
    mr.onstop = () => recEnd(r);
    scr.getVideoTracks()[0].addEventListener("ended", recStop);
    etRecBegin(r);
    mr.start(4000);
    r.tm = setInterval(recTick, 500);
    recBar();
  } catch (e) { stop(); VX.rec = null; recBar(); toast("Enregistrement impossible : " + e.message); }
}
/* ce navigateur bloque : on dit où aller, avec l'adresse à copier */
function recHelp() {
  const url = location.origin + location.pathname + "#etudes", d = document.createElement("dialog"); d.className = "et-z et-hp";
  d.innerHTML = `<h2>Ouvre l'application dans Chrome ou Edge</h2><p>${recPane() ? "Tu es dans la fenêtre de Claude. Elle ne permet pas de filmer l'écran." : "Ce navigateur a bloqué le partage d'écran."} Copie cette adresse et colle-la dans Chrome ou Edge :</p><input type="text" readonly value="${esc(url)}" aria-label="Adresse de l'application"><div class="actions"><button class="btn red" data-cp>Copier l'adresse</button><button class="btn" data-x>Fermer</button></div>`;
  const i = d.querySelector("input");
  d.querySelector("[data-cp]").addEventListener("click", async (e) => { const b = e.currentTarget; i.select(); let ok = false; try { await navigator.clipboard.writeText(url); ok = true; } catch (x) { ok = document.execCommand("copy"); } b.textContent = ok ? "Adresse copiée" : "Fais Ctrl + C"; });
  d.querySelector("[data-x]").addEventListener("click", () => d.close()); d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal();
}
function recPause() {
  const r = VX.rec; if (!r || r.fin) return;
  if (r.since) { r.ms += Date.now() - r.since; r.since = 0; r.mr.pause(); } else { r.since = Date.now(); r.mr.resume(); }
  recBar();
}
function recMark() {
  const r = VX.rec; if (!r || r.fin) return;
  const t = Math.floor(recSecs()); r.marks.push(t); etRecMark(r, t); toast(`Moment marqué à ${vTime(t)}.`); recBar();
}
function recStop() {
  const r = VX.rec; if (!r || r.fin) return;
  r.dur = recSecs(); r.ms = r.dur * 1000; r.since = 0; r.fin = true; clearInterval(r.tm);
  if (r.mr.state !== "inactive") r.mr.stop();
  r.stop(); recBar();
}
async function recEnd(r) {
  if (!r.fin) { r.dur = recSecs(); r.fin = true; clearInterval(r.tm); r.stop(); recBar(); }
  try {
    const f = await r.w.end(r.type.split(";")[0]);
    await etRecDone(r, f);
  } catch (e) {
    toast("La vidéo n'a pas pu être rangée : stockage plein ou bloqué.", 7000);
  }
  if (VX.pip) { VX.pip.close(); VX.pip = null; }
  VX.rec = null; recBar(); etRefresh();
}
const recHtml = () => {
  const r = VX.rec;
  return r.fin ? `<span class="rp-t"><i></i>Je range ta vidéo…</span>` : `<span class="rp-t ${r.since ? "on" : ""}"><i></i><b data-rt>${vTime(recSecs())}</b></span>
    <button type="button" data-rec="mark">Marquer ce moment${r.marks.length ? ` (${r.marks.length})` : ""}</button><button type="button" data-rec="pause">${r.since ? "Pause" : "Reprendre"}</button>
    ${window.documentPictureInPicture && !VX.pip ? `<button type="button" data-rec="pip">Mini-fenêtre</button>` : ""}<button type="button" class="r" data-rec="stop">Arrêter</button>`;
};
function recTick() { const t = vTime(recSecs()); [document, VX.pip && VX.pip.document].forEach((d) => d && d.querySelectorAll("[data-rt]").forEach((e) => { e.textContent = t; })); }
/* barre visible sur toutes les pages pendant l'enregistrement */
function recBar() {
  let b = document.getElementById("recBar");
  if (!VX.rec) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("div"); b.id = "recBar"; b.className = "rp"; b.setAttribute("role", "region"); b.setAttribute("aria-label", "Enregistrement en cours"); document.body.append(b); b.addEventListener("click", recClick); }
  b.innerHTML = recHtml();
  if (VX.pip) VX.pip.document.body.firstElementChild.innerHTML = recHtml();
}
function recClick(e) {
  const b = e.target.closest("[data-rec]"); if (!b) return;
  ({ mark: recMark, pause: recPause, stop: recStop, pip: recPip })[b.dataset.rec]();
}
/* petite fenêtre toujours au-dessus de TradingView, pour marquer un moment sans revenir ici */
async function recPip() {
  try {
    const w = await window.documentPictureInPicture.requestWindow({ width: 340, height: 130 });
    document.querySelectorAll('link[rel="stylesheet"]').forEach((l) => w.document.head.append(l.cloneNode()));
    const d = w.document.createElement("div"); d.className = "rp in"; w.document.body.append(d); d.addEventListener("click", recClick);
    VX.pip = w; w.addEventListener("pagehide", () => { VX.pip = null; if (VX.rec) recBar(); });
    recBar();
  } catch (e) { toast("Mini-fenêtre indisponible dans ce navigateur."); }
}
window.addEventListener("beforeunload", (e) => { if (VX.rec) { e.preventDefault(); e.returnValue = ""; } });
