/* Synchronisation entre appareils (version en ligne) : les données vont dans UN dépôt GitHub PRIVÉ qui t'appartient.
   La clé d'accès reste dans ce navigateur : elle n'est ni exportée, ni copiée dans les données, ni publiée. */
"use strict";

const SY = { key: "juvsync.cfg", metaKey: NS === "juv." ? "juvsync.meta" : NS + "#dates", busy: false, again: false, tm: null, last: 0, err: "", applying: false };
const SYNC_KEYS = ["trades", "tradesDel", "reviews", "monthReviews", "weeks", "prep", "events", "riskDays", "contracts", "valid", "checklist.v1", "checklists", "checklistsDel", "etudes", "etudesDel", "acad", "acadDel", "acVu", "live", "zonePick", "prises", "regles", "poiJour", "train"];
const syncCfg = () => { try { return JSON.parse(localStorage.getItem(SY.key)) || null; } catch (e) { return null; } };
/* possible en ligne, et dans la version ordinateur ouverte sur ce PC. Pas par le Wi-Fi (adresse http sans protection) : la clé n'y serait pas à l'abri. */
const syncable = () => !mbIs() && (!SERVED || ["localhost", "127.0.0.1"].includes(location.hostname));
const syncOn = () => syncable() && !!syncCfg();
const syncMeta = () => { try { return JSON.parse(localStorage.getItem(SY.metaKey)) || {}; } catch (e) { return {}; } };
const syncLabel = () => (SY.err ? `<b style="color:var(--red2)">${esc(SY.err)}</b>` : SY.last ? `à jour, ${new Date(SY.last).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })}` : "en cours");

/* appelé à chaque modification */
function syncTouch(k) {
  if (SY.applying || !SYNC_KEYS.includes(k)) return;
  const m = syncMeta(); m[k] = Date.now();
  try { localStorage.setItem(SY.metaKey, JSON.stringify(m)); } catch (e) { /* stockage plein */ }
  if (mbIs()) mbSoon(); else if (syncOn()) { clearTimeout(SY.tm); SY.tm = setTimeout(syncNow, 4000); }
}
/* Chrome et Edge ouverts sur le même ordinateur partagent le dossier du projet : chacun reprend ce que l'autre a noté.
   « valid » reste à chacun : l'Analyse le réécrit sans arrêt. */
async function syncPull() {
  const L = await DB.pull([...SYNC_KEYS.filter((k) => k !== "valid"), "vidFar"]), ks = L.filter((k) => k !== "vidFar");
  if (L.includes("vidFar")) vsShow();
  if (!ks.length) return false;
  const m = syncMeta(); ks.forEach((k) => { m[k] = Date.now(); });
  try { localStorage.setItem(SY.metaKey, JSON.stringify(m)); } catch (e) { /* stockage plein */ }
  syncApplied(); return true;
}
async function gh(path, opt = {}) {
  const c = syncCfg();
  return fetch(`https://api.github.com/repos/${c.repo}${path}`, { ...opt, cache: "no-store", headers: { Authorization: "Bearer " + c.token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(opt.headers || {}) } });
}
const b64 = (s) => { const u = new TextEncoder().encode(s); let o = ""; for (let i = 0; i < u.length; i += 8192) o += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(o); };

/* fusion : rien ne se perd si tu as noté des choses sur deux appareils */
const newer = (a, b) => (((b && b._t) || 0) > ((a && a._t) || 0) ? b : a || b);
function syncMerge(k, L, Rm, tL, tR, del) {
  if (Rm == null) return L;
  if (L == null) return ["trades", "checklists", "etudes", "acad", "train"].includes(k) ? Rm.filter((t) => !del.includes(t.id)) : Rm;
  if (["tradesDel", "checklistsDel", "etudesDel", "acadDel"].includes(k)) return Array.from(new Set([...Rm, ...L])).slice(-300);
  if (["trades", "checklists", "etudes", "acad", "train"].includes(k)) { const m = new Map(Rm.map((t) => [t.id, t])); L.forEach((t) => m.set(t.id, newer(t, m.get(t.id)))); return [...m.values()].filter((t) => !del.includes(t.id)); }
  if (k === "prises") { const o = { ...Rm }; Object.keys(L).forEach((i) => { o[i] = newer(L[i], Rm[i]); }); return o; }
  if (k === "weeks" || k === "prep") {
    const o = {};
    new Set([...Object.keys(L), ...Object.keys(Rm)]).forEach((d) => { o[d] = {}; new Set([...Object.keys(L[d] || {}), ...Object.keys(Rm[d] || {})]).forEach((m) => { o[d][m] = newer((L[d] || {})[m], (Rm[d] || {})[m]); }); });
    return o;
  }
  if (k === "events") { const m = new Map(Rm.map((t) => [t.id, t])); L.forEach((t) => m.set(t.id, tL >= tR || !m.has(t.id) ? t : m.get(t.id))); return [...m.values()]; }
  if (["acVu", "reviews", "monthReviews", "valid", "contracts", "zonePick"].includes(k)) return tL >= tR ? { ...Rm, ...L } : { ...L, ...Rm };
  return tL >= tR ? L : Rm;
}
async function syncNow() {
  if (!syncOn()) return;
  if (SY.busy) { SY.again = true; return; }
  SY.busy = true;
  try {
    if (SERVED) await syncPull();
    for (let essai = 0; essai < 3; essai++) {
      let remote = { data: {}, meta: {} }, sha;
      const rep = await gh("");
      if (rep.status === 401) throw new Error("clé refusée ou expirée");
      if (!rep.ok) throw new Error("dépôt introuvable avec cette clé");
      if (!(await rep.json()).private) throw new Error("ce dépôt est public : choisis un dépôt privé");
      const r = await gh("/contents/juv-donnees.json");
      if (r.ok) {
        sha = (await r.json()).sha;
        const raw = await gh(`/git/blobs/${sha}`, { headers: { Accept: "application/vnd.github.raw+json" } });
        if (!raw.ok) throw new Error("lecture impossible (" + raw.status + ")");
        remote = JSON.parse(await raw.text());
      } else if (r.status !== 404) throw new Error(r.status === 403 ? "clé sans accès au contenu du dépôt" : "GitHub répond " + r.status);

      const mL = syncMeta(), mR = remote.meta || {}, rd = remote.data || {}, meta = {}, data = {};
      const del = Array.from(new Set([...DB.get("tradesDel", []), ...(rd.tradesDel || []), ...DB.get("checklistsDel", []), ...(rd.checklistsDel || []), ...DB.get("etudesDel", []), ...(rd.etudesDel || []), ...DB.get("acadDel", []), ...(rd.acadDel || [])]));
      let changedHere = false;
      SY.applying = true;
      SYNC_KEYS.forEach((k) => {
        const L = DB.get(k, null), v = syncMerge(k, L, rd[k], mL[k] || 0, mR[k] || 0, del);
        if (v == null) return;
        data[k] = v; meta[k] = Math.max(mL[k] || 0, mR[k] || 0);
        if (JSON.stringify(v) !== JSON.stringify(L)) { DB.set(k, v); changedHere = true; }
      });
      SY.applying = false;
      const now = syncMeta(); Object.keys(meta).forEach((k) => { if ((now[k] || 0) < meta[k]) now[k] = meta[k]; });
      localStorage.setItem(SY.metaKey, JSON.stringify(now));

      let ok = true;
      if (Object.keys(data).some((k) => JSON.stringify(data[k]) !== JSON.stringify(rd[k]))) {
        const w = await gh("/contents/juv-donnees.json", { method: "PUT", body: JSON.stringify({ message: "Juv Trading", content: b64(JSON.stringify({ app: "Juv Trading", meta, data })), sha }) });
        if (w.status === 409 || w.status === 422) ok = false; // un autre appareil a écrit entre-temps : on relit et on refusionne
        else if (w.status === 403 || w.status === 404) throw new Error("clé sans droit d'écriture sur ce dépôt");
        else if (!w.ok) throw new Error("enregistrement refusé (" + w.status + ")");
      }
      if (ok) { SY.last = Date.now(); SY.err = ""; if (changedHere) syncApplied(); break; }
      if (essai === 2) throw new Error("appareils occupés, nouvel essai bientôt");
    }
  } catch (e) { SY.applying = false; SY.err = /fetch/i.test(e.message) ? "pas de connexion" : e.message; }
  SY.busy = false;
  const st = document.getElementById("syncState"), si = document.getElementById("saveInfo");
  if (st) st.innerHTML = syncLabel(); else if (si && syncOn() && !SERVED) si.innerHTML = `Synchronisation : ${syncLabel()}.`;
  if (!SY.err) vidSync(); // les vidéos suivent, sans retenir le reste
  if (SY.again) { SY.again = false; clearTimeout(SY.tm); SY.tm = setTimeout(syncNow, 1500); }
}
/* des données sont arrivées d'un autre appareil : on rafraîchit, sauf si tu es en train d'écrire */
function syncApplied() {
  rgApply(); CL = loadCL(); updateMini();
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) { toast("Nouvelles données reçues."); return; }
  if (J.view !== "edit" && !SES.open && !etBusy()) { const y = window.scrollY; render(); window.scrollTo(0, y); }
}
/* captures du journal : un fichier chacune, dans le même dépôt privé */
const imgOk = (id) => syncOn() && /^[\w-]{1,64}$/.test(id);
async function syncImgPut(id, data) {
  if (mbIs()) return mbImgPut(id, data);
  if (!imgOk(id)) return;
  const warn = () => toast("Capture gardée sur cet appareil, mais pas encore synchronisée.");
  try {
    const p = `/contents/captures/${id}.jpg`, g = await gh(p), sha = g.ok ? (await g.json()).sha : undefined;
    const r = await gh(p, { method: "PUT", body: JSON.stringify({ message: "capture", content: data.split(",")[1], sha }) });
    if (!r.ok) warn();
  } catch (e) { warn(); }
}
async function syncImgGet(id) {
  if (NS !== "juv.") return mbImgGet(id);
  if (!imgOk(id)) return null;
  try {
    const r = await gh(`/contents/captures/${id}.jpg`, { headers: { Accept: "application/vnd.github.raw+json" } });
    if (!r.ok) return null;
    const b = await r.blob();
    return await new Promise((res) => { const f = new FileReader(); f.onload = () => res(String(f.result).replace(/^data:[^;]*/, "data:image/jpeg")); f.onerror = () => res(null); f.readAsDataURL(b); });
  } catch (e) { return null; }
}

/* ── carte de réglage (page Journal, version en ligne) ── */
function syncCard() {
  const c = syncCfg();
  if (c) return `<section class="card" style="margin-bottom:16px"><div class="sec-head"><h2 style="margin:0">Mes appareils sont synchronisés</h2><span class="chip ok">activé</span></div>
    <p class="note">Dépôt privé : <b>${esc(c.repo)}</b>. Pour ajouter un appareil, ouvre l'application dessus et entre le même dépôt et ta clé.</p>
    <div class="actions"><button class="btn" data-sy="now">Synchroniser maintenant</button><button class="btn ghost" data-sy="off">Retirer la clé de cet appareil</button></div></section>`;
  return `<details class="card" style="margin-bottom:16px"><summary><b>Retrouver mon journal et ma préparation sur tous mes appareils</b></summary>
    <p style="margin-top:12px">Sans ce réglage, l'ordinateur et le téléphone gardent chacun leurs données. Avec lui, elles passent par un dépôt GitHub <b>privé</b>, que toi seul peux lire.</p>
    <ol class="steps-ol">
      <li>Crée un dépôt <b>privé</b> nommé <code>juv-donnees</code> sur <a class="lnk" href="https://github.com/new" target="_blank" rel="noopener">github.com/new</a>.</li>
      <li>Ouvre <a class="lnk" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">la page des clés d'accès</a>. Choisis « Only select repositories » → <code>juv-donnees</code>, puis Permissions → <b>Contents : Read and write</b>. Rien d'autre.</li>
      <li>Copie la clé (elle commence par <code>github_pat_</code>) et colle-la ici, sur chaque appareil.</li>
    </ol>
    <form class="fields" data-syform autocomplete="off">
      <label class="field"><span>Dépôt privé</span><input type="text" name="repo" placeholder="ton-nom/juv-donnees" autocapitalize="off" spellcheck="false" required></label>
      <label class="field"><span>Clé d'accès</span><input type="password" name="token" placeholder="github_pat_…" autocomplete="off" required></label>
      <div class="actions"><button class="btn red" type="submit">Activer la synchronisation</button></div>
      <p class="note">La clé reste dans ce navigateur. N'active pas ceci sur un appareil que tu partages.</p>
    </form></details>`;
}
function bindSync(box) {
  const on = (s, f) => { const b = box.querySelector(s); b && b.addEventListener("click", f); };
  on('[data-sy="now"]', async () => { await syncNow(); toast(SY.err ? "Synchronisation impossible : " + SY.err : "Synchronisé."); });
  on('[data-sy="off"]', () => { if (confirm("Retirer la clé de cet appareil ? Tes données restent ici et dans ton dépôt privé.")) { localStorage.removeItem(SY.key); SY.last = 0; SY.err = ""; render(); } });
  const f = box.querySelector("[data-syform]");
  f && f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const repo = f.repo.value.trim().replace(/^https:\/\/github\.com\//, "").replace(/\.git$|\/$/g, ""), token = f.token.value.trim(), btn = f.querySelector("button");
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { toast("Écris le dépôt comme ceci : ton-nom/juv-donnees"); return; }
    btn.disabled = true;
    localStorage.setItem(SY.key, JSON.stringify({ repo, token }));
    await syncNow();
    if (SY.err) { localStorage.removeItem(SY.key); toast("Pas activé : " + SY.err + ".", 6000); btn.disabled = false; SY.err = ""; return; }
    toast("Synchronisation activée."); render();
    // les captures déjà présentes sur cet appareil partent aussi
    const all = await IMG.all().catch(() => ({})); for (const [k, v] of Object.entries(all)) await syncImgPut(k, v);
  });
}
document.addEventListener("juv:ready", () => {
  if (SERVED) {
    const pull = async () => { if ((await syncPull()) && syncOn()) { clearTimeout(SY.tm); SY.tm = setTimeout(syncNow, 1500); } };
    setInterval(pull, 20000); window.addEventListener("focus", pull); document.addEventListener("visibilitychange", () => { if (!document.hidden) pull(); });
  }
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  if (!syncable()) return;
  syncNow();
  setInterval(() => { if (SERVED || !document.hidden) syncNow(); }, 5 * 60000);
  document.addEventListener("visibilitychange", () => { clearTimeout(SY.tm); syncNow(); });
});
