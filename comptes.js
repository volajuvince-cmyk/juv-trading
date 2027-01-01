/* Comptes Firebase (Google) : chacun s'inscrit et utilise l'application ; l'Académie s'ouvre quand j'accepte la personne. Chargé en premier : il décide où les données de cette personne sont rangées.
   Ces deux valeurs ne sont pas secrètes : ce sont les règles de sécurité (MB_RULES), appliquées chez Google, qui protègent les données.
   Tant qu'elles sont vides, l'application marche comme avant, sans comptes. */
"use strict";

/* en ligne, l'application refuse de s'ouvrir cachée dans la page de quelqu'un d'autre (faux boutons posés par-dessus) */
if (window.top !== window.self && /\.github\.io$/.test(location.hostname)) { window.stop(); document.documentElement.textContent = ""; throw new Error("Affichage dans une autre page refusé"); }

const MB_CFG = { key: "AIzaSyDgQKP1sQ6B3ut-LPCOkNRrZS6hCS561g4", project: "juv-trading" };
const MB_ID = "https://identitytoolkit.googleapis.com/v1", MB_TK = "https://securetoken.googleapis.com/v1", MB_FS = "https://firestore.googleapis.com/v1";
const MB_APP = "https://volajuvince-cmyk.github.io/juv-trading/";
const mbCfg = () => !!(MB_CFG.key && MB_CFG.project);

/* session de cet appareil : role « a » = responsable, « m » = personne inscrite, « » = adresse pas encore confirmée ; ac = l'Académie lui est ouverte */
const MB = { s: null, view: "in", err: "", msg: "", busy: false, list: null, tm: null, last: 0, serr: "", sync: false, again: false, far: null };
try { MB.s = mbCfg() ? JSON.parse(localStorage.getItem("juvmb.ses")) : null; } catch (e) { MB.s = null; }
const mbSave = () => { if (MB.s) { if (SERVED && MB.s.role === "m") MB.s.role = ""; MB.s.ns = !SERVED && MB.s.role !== "a"; } try { MB.s ? localStorage.setItem("juvmb.ses", JSON.stringify(MB.s)) : localStorage.removeItem("juvmb.ses"); } catch (e) { /* stockage bloqué */ } };
const mbIs = () => !!MB.s && MB.s.role === "m";
const mbChef = () => !!MB.s && MB.s.role === "a";
/* un membre a son propre tiroir sur l'appareil : deux comptes ne se mélangent jamais, et mes données à moi ne bougent pas */
const NS = MB.s && MB.s.ns ? `juvm.${MB.s.uid}.` : "juv.";
const NSDB = NS === "juv." ? "" : "-" + MB.s.uid;
/* en ligne, il faut un compte ; sur mon ordinateur, l'application reste ouverte */
const mbGate = () => mbCfg() && !SERVED && !(mbIs() || mbChef());

/* ── règles de sécurité à coller dans Firebase : UID est remplacé par le mien ── */
const MB_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function ok() { return request.auth != null && request.auth.token.email_verified == true; }
    function chef() { return ok() && request.auth.uid == 'MON_UID'; }
    function membre() { return ok() && exists(/databases/$(db)/documents/membres/$(request.auth.token.email)); }
    function moi(u) { return request.auth != null && request.auth.uid == u; }
    // la liste des membres : seul le responsable la voit et la change
    match /membres/{mail} {
      allow get: if chef() || (ok() && request.auth.token.email == mail);
      allow list, delete: if chef();
      allow create, update: if chef() && request.resource.data.keys().hasOnly(['nom', 'at']) && request.resource.data.nom is string && request.resource.data.nom.size() <= 80;
    }
    // une personne inscrite demande l'Académie, avec sa propre adresse seulement
    match /demandes/{mail} {
      allow get, delete: if chef() || (ok() && request.auth.token.email == mail);
      allow list: if chef();
      allow create, update: if ok() && request.auth.token.email == mail && request.resource.data.keys().hasOnly(['nom', 'at']) && request.resource.data.nom is string && request.resource.data.nom.size() <= 80 && request.resource.data.at is int;
    }
    // l'Académie : les membres lisent, seul le responsable écrit
    match /academie/liste {
      allow get: if chef() || membre();
      allow write: if chef();
    }
    // qui est en ligne : chacun écrit sa propre fiche, seul le responsable voit celles des autres
    match /presence/{u} {
      allow get, delete: if chef() || moi(u);
      allow list: if chef();
      allow create, update: if ok() && moi(u) && request.resource.data.keys().hasOnly(['nom', 'mail', 'p', 'on', 'd', 'm', 'n', 's']) && request.resource.data.keys().hasAll(['nom', 'mail', 'p', 'on', 'd', 'm', 'n', 's'])
        && request.resource.data.mail == request.auth.token.email && request.resource.data.nom is string && request.resource.data.nom.size() <= 80
        && request.resource.data.p is string && request.resource.data.p.size() <= 120 && request.resource.data.d is string && request.resource.data.d.size() <= 20
        && request.resource.data.m is string && request.resource.data.m.size() <= 600 && request.resource.data.on in [0, 1] && request.resource.data.n is int && request.resource.data.s == request.time;
    }
    // la Communauté : seules les personnes acceptées et le responsable lisent et écrivent
    function dedans() { return chef() || membre(); }
    function fiche() { return getAfter(/databases/$(db)/documents/profils/$(request.auth.uid)).data; }
    // signé de son propre pseudo, un seul envoi à la fois, à l'heure de Google, et pas si la personne est bloquée
    function signe(id) {
      let d = request.resource.data;
      return dedans() && d.u == request.auth.uid && d.n == fiche().nom && fiche().l == id && fiche().s == request.time && d.s == request.time
        && (d.r == 0 || (d.r == 1 && chef())) && !exists(/databases/$(db)/documents/bloques/$(request.auth.uid));
    }
    // un pseudo appartient à une seule personne
    match /pseudos/{bas} {
      allow get: if dedans();
      allow create: if dedans() && request.resource.data.keys().hasOnly(['u']) && request.resource.data.u == request.auth.uid && fiche().nom.lower() == bas;
      allow delete: if chef() || (moi(resource.data.u) && !existsAfter(/databases/$(db)/documents/profils/$(request.auth.uid)));
    }
    match /profils/{u} {
      allow get, delete: if chef() || moi(u);
      allow create: if dedans() && moi(u) && request.resource.data.keys().hasOnly(['nom', 'l', 's']) && request.resource.data.l == '' && request.resource.data.s == request.time
        && request.resource.data.nom is string && request.resource.data.nom.matches('^[A-Za-z0-9_]{3,20}$') && (chef() || !request.resource.data.nom.lower().matches('.*(juv|admin|moder|respons).*'))
        && getAfter(/databases/$(db)/documents/pseudos/$(request.resource.data.nom.lower())).data.u == u;
      allow update: if dedans() && moi(u) && request.resource.data.keys().hasOnly(['nom', 'l', 's']) && request.resource.data.nom == resource.data.nom && request.resource.data.s == request.time
        && request.resource.data.l is string && request.resource.data.l.size() <= 40 && request.time > resource.data.s + duration.value(8, 's');
    }
    match /salon/{id} {
      allow get: if dedans();
      allow list: if dedans() || (ok() && resource.data.u == request.auth.uid);
      allow create: if signe(id) && request.resource.data.keys().hasOnly(['u', 'n', 'r', 'k', 'm', 'd', 't', 'x', 'g', 's']) && request.resource.data.k in ['a', 'q'] && request.resource.data.d in ['', 'Achat', 'Vente'] && request.resource.data.g in [0, 1]
        && request.resource.data.m is string && request.resource.data.m.size() <= 12 && request.resource.data.t is string && request.resource.data.t.size() >= 5 && request.resource.data.t.size() <= 90
        && request.resource.data.x is string && request.resource.data.x.size() >= 10 && request.resource.data.x.size() <= 2000;
      allow delete: if chef() || moi(resource.data.u);
    }
    match /salonimg/{id} {
      allow get: if dedans();
      allow create: if dedans() && request.resource.data.keys().hasOnly(['u', 'v']) && request.resource.data.u == request.auth.uid && request.resource.data.v is string && request.resource.data.v.size() <= 400000
        && fiche().l == id && getAfter(/databases/$(db)/documents/salon/$(id)).data.u == request.auth.uid && getAfter(/databases/$(db)/documents/salon/$(id)).data.g == 1;
      allow delete: if chef() || resource == null || moi(resource.data.u);
    }
    match /salonrep/{id} {
      allow get: if dedans();
      allow list: if dedans() || (ok() && resource.data.u == request.auth.uid);
      allow create: if signe(id) && request.resource.data.keys().hasOnly(['u', 'n', 'r', 'p', 'x', 's']) && request.resource.data.p is string && exists(/databases/$(db)/documents/salon/$(request.resource.data.p))
        && request.resource.data.x is string && request.resource.data.x.size() >= 2 && request.resource.data.x.size() <= 1000;
      // l'auteur d'une publication retire aussi les commentaires quand il la supprime
      allow delete: if chef() || moi(resource.data.u) || (ok() && get(/databases/$(db)/documents/salon/$(resource.data.p)).data.u == request.auth.uid);
    }
    // un signalement par personne et par message ; seul le responsable les lit
    match /signale/{id} {
      allow get, list, delete: if chef();
      allow create: if dedans() && request.resource.data.keys().hasOnly(['c', 'i', 'p', 'w', 'u', 's']) && request.resource.data.u == request.auth.uid && request.resource.data.s == request.time && id == request.resource.data.i + '_' + request.auth.uid
        && request.resource.data.c in ['salon', 'salonrep'] && request.resource.data.w is string && request.resource.data.w.size() <= 60 && request.resource.data.p is string && request.resource.data.p.size() <= 40
        && exists(/databases/$(db)/documents/$(request.resource.data.c)/$(request.resource.data.i));
    }
    match /bloques/{u} {
      allow get: if chef() || moi(u);
      allow list, delete: if chef();
      allow create, update: if chef() && request.resource.data.keys().hasOnly(['nom', 's']) && request.resource.data.nom is string && request.resource.data.nom.size() <= 20;
    }
    // le journal de chacun : personne d'autre, pas même le responsable depuis l'application
    match /donnees/{u}/{tiroir}/{cle} {
      allow read, delete: if moi(u) && tiroir in ['cles', 'images'];
      allow create, update: if ok() && moi(u) && tiroir in ['cles', 'images']
        && request.resource.data.keys().hasOnly(['v', 't', 's']) && request.resource.data.keys().hasAll(['v', 't', 's']) && request.resource.data.v is string && request.resource.data.s == request.time;
    }
  }
}
`;

/* ── appels ── */
const MB_ERR = { EMAIL_EXISTS: "Un compte existe déjà avec cette adresse. Connecte-toi, ou touche « Mot de passe oublié »", INVALID_LOGIN_CREDENTIALS: "Adresse ou mot de passe incorrect", EMAIL_NOT_FOUND: "Adresse ou mot de passe incorrect", INVALID_PASSWORD: "Adresse ou mot de passe incorrect", INVALID_EMAIL: "Cette adresse e-mail n'est pas valable", WEAK_PASSWORD: "Mot de passe trop court", PASSWORD_DOES_NOT_MEET_REQUIREMENTS: "Mot de passe trop simple", TOO_MANY_ATTEMPTS_TRY_LATER: "Trop d'essais. Attends quelques minutes", USER_DISABLED: "Ce compte est désactivé" };
async function mbCall(url, opt = {}) {
  let r; try { r = await fetch(url, { ...opt, cache: "no-store", signal: AbortSignal.timeout(20000) }); } catch (e) { const x = new Error("Pas de connexion"); x.net = true; throw x; }
  const j = await r.json().catch(() => ({})); if (r.ok) return j;
  const q = (Array.isArray(j) ? j[0] : j).error || {}, c = String(q.message || "").split(/[ :]/)[0], x = new Error(MB_ERR[c] || (r.status === 429 ? "Limite gratuite atteinte. Réessaie plus tard" : `Le service répond ${r.status}`));
  x.code = r.status; x.st = q.status || ""; x.c = c; throw x;
}
const mbAuth = (m, body) => mbCall(`${MB_ID}/accounts:${m}?key=${encodeURIComponent(MB_CFG.key)}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Firebase-Locale": "fr" }, body: JSON.stringify(body) });
/* le jeton dure une heure ; un seul renouvellement à la fois */
async function mbTok(force) {
  if (!MB.s) throw new Error("Non connecté");
  if (!force && MB.s.id && MB.s.exp > Date.now() + 60000) return MB.s.id;
  if (!MB.tk) MB.tk = (async () => {
    const s = MB.s;
    try {
      const j = await mbCall(`${MB_TK}/token?key=${encodeURIComponent(MB_CFG.key)}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: s.ref }) });
      Object.assign(s, { id: j.id_token, ref: j.refresh_token, exp: Date.now() + j.expires_in * 1000 }); if (MB.s === s) mbSave(); return s.id;
    } catch (e) {
      if (e.code === 400 && /TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN/.test(e.c)) { MB.s = null; mbSave(); location.reload(); }
      throw e;
    }
  })().finally(() => { MB.tk = null; });
  return MB.tk;
}
const mbRoot = () => `projects/${MB_CFG.project}/databases/(default)/documents`;
const mbPath = (...p) => `${mbRoot()}/${p.map(encodeURIComponent).join("/")}`, mbName = (...p) => `${mbRoot()}/${p.join("/")}`;
async function mbFs(path, opt = {}) { const t = await mbTok(); return mbCall(`${MB_FS}/${path}`, { ...opt, headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" } }); }
const mbVal = (v) => (typeof v === "number" ? { integerValue: String(Math.round(v)) } : { stringValue: String(v) });
const mbFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, mbVal(v)]));
const mbRead = (d) => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, v.integerValue != null ? +v.integerValue : v.stringValue != null ? v.stringValue : v.timestampValue]));
const mbGet = async (...p) => { try { return await mbFs(mbPath(...p)); } catch (e) { if (e.code === 404) return null; throw e; } };
const mbDel = (...p) => mbFs(mbPath(...p), { method: "DELETE" });
/* écrit un document ; stamp : l'heure de Google est ajoutée ; pre : seulement si personne n'a écrit entre-temps */
const mbPut = (p, o, stamp, pre) => mbFs(`${mbRoot()}:commit`, { method: "POST", body: JSON.stringify({ writes: [{ update: { name: mbName(...p), fields: mbFields(o) }, ...(stamp ? { updateTransforms: [{ fieldPath: "s", setToServerValue: "REQUEST_TIME" }] } : {}), ...(pre ? { currentDocument: pre } : {}) }] }) });
async function mbAll(...p) { const L = []; let t = ""; do { const j = await mbFs(`${mbPath(...p)}?pageSize=300${t ? "&pageToken=" + encodeURIComponent(t) : ""}`); L.push(...(j.documents || [])); t = j.nextPageToken || ""; } while (t); return L; }

/* ── entrer, sortir ── */
const mbMail = (s) => String(s || "").trim().toLowerCase();
function mbIn(j) { MB.s = { uid: j.localId, email: mbMail(j.email), id: j.idToken, ref: j.refreshToken, exp: Date.now() + (+j.expiresIn || 3600) * 1000, role: "", nom: "", ver: false }; }
/* responsable, membre ou rien : c'est Google qui répond, pas l'application */
async function mbRole() {
  const s = MB.s, u = ((await mbAuth("lookup", { idToken: await mbTok() })).users || [])[0] || {};
  if (u.displayName) s.nom = u.displayName;
  if (u.emailVerified && !s.ver) { await mbTok(true); s.ver = true; } // le nouveau jeton dit que l'adresse est confirmée
  if (!s.ver) return "";
  try { await mbFs(`${mbPath("membres")}?pageSize=1`); return "a"; } catch (e) { if (e.code !== 403) throw e; }
  const mine = (c) => mbGet(c, s.email).catch((e) => { if (e.code === 403) return null; throw e; }), [d, q] = await Promise.all([mine("membres"), mine("demandes")]);
  s.ac = !!d; s.dem = !d && !!q; if (d && !s.nom) s.nom = mbRead(d).nom || "";
  return "m";
}
async function mbEnter(j) {
  mbIn(j); try { MB.s.role = await mbRole(); } catch (e) { MB.s = null; throw e; }
  // sur mon ordinateur, seul le responsable se connecte : mbSave refuse un compte de membre
  mbSave();
}
async function mbOut() {
  if (NS !== "juv." && mbIs()) {
    await mbSync(); if ((MB.serr || mbPend().length) && !confirm("Tes dernières modifications ne sont pas encore dans ton compte. Te déconnecter quand même ? Elles seront perdues.")) return;
  }
  if (PZ.on) await pzSend(false);
  mbForget(); MB.s = null; mbSave(); location.reload();
}
/* l'appareil peut être partagé : le journal du membre n'y reste pas. Ses vidéos y restent, car elles ne sont nulle part ailleurs. */
function mbForget() {
  if (NS === "juv.") return;
  clearTimeout(MB.tm); MB.off = true;
  Object.keys(localStorage).filter((k) => k.startsWith(NS)).forEach((k) => localStorage.removeItem(k));
  indexedDB.deleteDatabase("juvTrading" + NSDB);
}
/* tout effacer : chez Google, puis ici, puis le compte */
async function mbErase(pw) {
  const j = await mbAuth("signInWithPassword", { email: MB.s.email, password: pw, returnSecureToken: true });
  Object.assign(MB.s, { id: j.idToken, ref: j.refreshToken, exp: Date.now() + 3500000 }); MB.off = true; clearTimeout(MB.tm);
  while (MB.sync) await new Promise((r) => setTimeout(r, 100));
  for (const t of ["cles", "images"]) for (const d of await mbAll("donnees", MB.s.uid, t)) await mbDel("donnees", MB.s.uid, t, d.name.split("/").pop());
  await coErase().catch((e) => { if (e.code !== 403) throw e; });
  await mbDel("demandes", MB.s.email).catch(() => {}); await mbDel("presence", MB.s.uid).catch(() => {});
  await mbAuth("delete", { idToken: MB.s.id });
  mbForget(); indexedDB.deleteDatabase("juvVideos" + NSDB); MB.s = null; mbSave(); location.reload();
}

/* ── le journal du membre, sur tous ses appareils ── */
const MB_SKIP = ["valid", "acad", "acadDel"]; // « valid » est recalculé sans arrêt par l'Analyse
const mbKeys = () => SYNC_KEYS.filter((k) => !MB_SKIP.includes(k));
const mbHash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0; return `${s.length}.${h}`; };
const mbSt = () => { try { return JSON.parse(localStorage.getItem(NS + "#compte")) || { s: "", u: {}, h: {} }; } catch (e) { return { s: "", u: {}, h: {} }; } };
const mbPend = () => { const st = mbSt(); return mbKeys().filter((k) => { const v = localStorage.getItem(NS + k); return v != null && v !== "null" && mbHash(v) !== st.h[k]; }); };
function mbSoon() { if (!mbIs() || MB.off) return; clearTimeout(MB.tm); MB.tm = setTimeout(mbSync, 4000); }
async function mbSync() {
  if (!mbIs() || MB.off) return;
  if (MB.sync) { MB.again = true; return; }
  MB.sync = true;
  try {
    for (let n = 0; ; n++) {
      // ce qui a changé ailleurs depuis la dernière fois, et seulement ça
      const st = mbSt(), rows = await mbFs(`${mbPath("donnees", MB.s.uid)}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "cles" }], ...(st.s ? { where: { fieldFilter: { field: { fieldPath: "s" }, op: "GREATER_THAN", value: { timestampValue: st.s } } } } : {}), orderBy: [{ field: { fieldPath: "s" } }] } }) });
      const far = {}; rows.filter((r) => r.document).forEach((r) => { const v = mbRead(r.document); far[r.document.name.split("/").pop()] = { ...v, u: r.document.updateTime }; });
      const val = (k) => { try { return far[k] ? JSON.parse(far[k].v) : null; } catch (e) { return null; } }, meta = syncMeta();
      const del = [...new Set(["tradesDel", "checklistsDel", "etudesDel"].flatMap((k) => [...DB.get(k, []), ...(val(k) || [])]))];
      let moved = false; SY.applying = true;
      try {
        for (const k of mbKeys()) {
          if (!far[k]) continue; const L = DB.get(k, null), v = syncMerge(k, L, val(k), meta[k] || 0, far[k].t || 0, del);
          if (v != null && JSON.stringify(v) !== JSON.stringify(L)) { DB.set(k, v); moved = true; }
          meta[k] = Math.max(meta[k] || 0, far[k].t || 0); st.u[k] = far[k].u; st.h[k] = mbHash(far[k].v); if (far[k].s > st.s) st.s = far[k].s;
        }
      } finally { SY.applying = false; }
      if (MB.off) return;
      localStorage.setItem(SY.metaKey, JSON.stringify(meta)); localStorage.setItem(NS + "#compte", JSON.stringify(st));
      if (moved) syncApplied();
      let clash = false;
      for (const k of mbPend()) {
        const v = localStorage.getItem(NS + k); if (v.length > 900000) throw new Error("Une partie de ton journal est trop lourde pour ton compte. Exporte une sauvegarde");
        try {
          const w = await mbPut(["donnees", MB.s.uid, "cles", k], { v, t: syncMeta()[k] || Date.now() }, true, st.u[k] ? { updateTime: st.u[k] } : { exists: false });
          st.u[k] = w.writeResults[0].updateTime; st.h[k] = mbHash(v); if (MB.off) return; localStorage.setItem(NS + "#compte", JSON.stringify(st));
        } catch (e) { if (e.code === 409 || e.st === "FAILED_PRECONDITION") { clash = true; continue; } throw e; } // un autre appareil a écrit : on relit et on fusionne
      }
      if (!clash) break; if (n > 3) throw new Error("Appareils occupés, nouvel essai bientôt");
      st.s = ""; localStorage.setItem(NS + "#compte", JSON.stringify(st));
    }
    MB.serr = ""; MB.last = Date.now();
  } catch (e) { MB.serr = e.message; if (e.code === 403) mbCheck(); }
  MB.sync = false;
  const el = document.getElementById("mbState"); if (el) el.innerHTML = mbLabel();
  if (MB.again) { MB.again = false; mbSoon(); }
}
const mbLabel = () => (MB.serr ? `<b style="color:var(--red2)">${esc(MB.serr)}</b>` : MB.last ? `à jour, ${new Date(MB.last).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })}` : "en cours");
/* captures du membre */
async function mbImgPut(id, data) {
  try { if (data.length > 1000000) throw new Error(); await mbPut(["donnees", MB.s.uid, "images", id], { v: data, t: Date.now() }, true); } catch (e) { toast("Capture gardée sur cet appareil seulement."); }
}
const mbImgGet = async (id) => { try { const d = await mbGet("donnees", MB.s.uid, "images", id), v = d && mbRead(d).v; return /^data:image\/(jpeg|png|webp);base64,/.test(v || "") ? v : null; } catch (e) { return null; } };

/* ── l'Académie ── */
/* ce que les membres reçoivent : jamais la référence à une vidéo de mes études, ni d'où vient l'exercice */
const acShare = (x) => acOn(x) && (x.k === "exo" || !!acUrl(x.link) || (x.k === "live" && !!acUrl(x.rep)));
const mbPack0 = (no) => JSON.stringify(getAcad().filter(acShare).sort((a, b) => a.at - b.at).map((x) => ({ id: x.id, at: x.at, k: x.k, th: x.th, titre: x.titre.trim(), txt: x.txt.trim(), link: acUrl(x.link), rep: acUrl(x.rep), date: x.date, h: x.h, min: x.min, sol: x.sol.trim(), but: x.but, ...(Number.isInteger(x.niv) ? { niv: x.niv } : {}), ...(Number.isFinite(x.pos) ? { pos: x.pos } : {}), ...(acOkCov(x.cov) && !no.has(x.id) ? { cov: x.cov } : {}) })));
/* la liste a une taille limite : si mes photos la dépassent, les plus anciennes qui ont déjà une affiche YouTube restent chez moi */
function mbPack() {
  const no = new Set(), L = getAcad().filter((x) => x.cov && acYtOf(x)).sort((a, b) => a.at - b.at); let v = mbPack0(no);
  while (v.length > 850000 && L.length) { no.add(L.shift().id); v = mbPack0(no); }
  return v;
}
async function mbAcad() {
  if (mbIs() && !MB.s.ac) { if (DB.get("acadM", []).length) DB.set("acadM", []); return; }
  const d = await mbGet("academie", "liste"), v = d ? mbRead(d).v : "[]";
  if (mbChef()) { MB.far = v; return; }
  let L = []; try { L = JSON.parse(v); } catch (e) { return; }
  L = L.filter((x) => x && AC_K[x.k]).map((x) => ({ ...acNew(x.k), ...x, vid: "", cov: acOkCov(x.cov), on: true }));
  if (JSON.stringify(L) !== JSON.stringify(DB.get("acadM", []))) { DB.set("acadM", L); if (location.hash === "#etudes" && AC.tab === "ac" && !ET.id && !TN.on) etRefresh(); }
}
/* différence entre ce que j'ai préparé et ce que les membres voient */
function mbDiff() {
  let F = []; try { F = JSON.parse(MB.far || "[]"); } catch (e) { /* illisible : tout sera renvoyé */ }
  const N = JSON.parse(mbPack()), f = new Map(F.map((x) => [x.id, JSON.stringify(x)])), n = new Set(N.map((x) => x.id));
  return { add: N.filter((x) => !f.has(x.id)), mod: N.filter((x) => f.has(x.id) && f.get(x.id) !== JSON.stringify(x)), del: F.filter((x) => !n.has(x.id)), n: N.length };
}
async function mbSend() {
  await mbAcad(); const d = mbDiff(), v = mbPack();
  if (d.del.length && !confirm(`Ces éléments vont disparaître chez les membres : ${d.del.map((x) => x.titre).join(", ")}. Continuer ?`)) return;
  if (v.length > 900000) throw new Error("L'Académie est trop lourde. Retire quelques photos de couverture");
  await mbPut(["academie", "liste"], { v }); MB.far = v; toast(d.n ? "Envoyé aux membres." : "L'Académie des membres est vide.");
}

/* ── vérifie l'accès au démarrage, puis de temps en temps ── */
async function mbCheck() {
  if (!MB.s || MB.off) return;
  try { const was = MB.s.role, ac = MB.s.ac; let r = await mbRole(); if (SERVED && r === "m") r = ""; if (r !== was) { MB.s.role = r; mbSave(); if (!SERVED || was) location.reload(); return; } mbSave(); if (r) await mbAcad(); if (r === "a") await mbList(); if (r === "m" && ac !== MB.s.ac) { toast(MB.s.ac ? "L'Académie t'est ouverte." : "Ton accès à l'Académie est fermé."); if (location.hash === "#etudes") etRefresh(); else if (location.hash === "#journal") mbPaint(); } } catch (e) { MB.serr = e.message; }
}
document.addEventListener("juv:ready", () => {
  if (!MB.s) return;
  const go = async () => { await mbCheck(); if (mbIs()) mbSync(); };
  go(); setInterval(() => { if (!document.hidden) go(); }, 5 * 60000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) { if (mbIs() && mbPend().length) mbSync(); } else if (mbIs()) mbSync(); });
});

/* ── écrans ── */
const mbEye = `<button type="button" class="mb-o" data-mba="eye" aria-pressed="false">Afficher</button>`;
function mbForm(chef) {
  const up = MB.view === "up", fg = MB.view === "fg", v = (x) => esc(x || "");
  return `${fg ? "" : `<div class="mb-t" role="group" aria-label="Connexion ou inscription">${[["in", "Connexion"], ["up", "Inscription"]].map(([k, n]) => `<button type="button" data-mbv="${k}" class="${MB.view === k ? "on" : ""}" aria-pressed="${MB.view === k}">${n}</button>`).join("")}</div>`}
    <form class="fields" data-mbf novalidate>${up ? `<label class="field"><span>Prénom</span><input type="text" name="nom" maxlength="60" autocomplete="given-name" value="${v(MB.nom)}"></label>` : ""}
    <label class="field"><span>Adresse e-mail</span><input type="email" name="email" autocomplete="username" autocapitalize="off" spellcheck="false" value="${v(MB.mail)}"></label>
    ${fg ? "" : `<div class="field"><label for="mbPw"><span>Mot de passe</span></label><div class="mb-pw"><input id="mbPw" type="password" name="pw" autocomplete="${up ? "new-password" : "current-password"}">${mbEye}</div>${up ? `<small>8 caractères ou plus.</small>` : `<button type="button" class="mb-k" data-mbv="fg">Mot de passe oublié ?</button>`}</div>`}
    <p class="mb-e" role="alert">${esc(MB.err)}</p>${MB.msg ? `<p class="mb-m" role="status">${esc(MB.msg)}</p>` : ""}
    <button class="btn red" type="submit" ${MB.busy ? "disabled" : ""}>${MB.busy ? "Un instant…" : up ? "Créer mon compte" : fg ? "Recevoir le lien" : "Me connecter"}</button>
    ${fg ? `<button type="button" class="mb-k" data-mbv="in">← Revenir à la connexion</button>` : ""}</form>
    ${up && !chef ? `<details><summary>Où vont mes données ?</summary><p>Mon journal, mes règles et mes exercices sont enregistrés dans mon compte, chez Google (Firebase). Les autres personnes ne les voient pas. La personne responsable de l'application ne les voit pas dans l'application, mais elle peut techniquement y accéder. Elle voit quand je suis en ligne, combien de temps je reste et la partie de l'application que j'utilise. Ce que je publie dans la Communauté, je le signe d'un pseudo et les membres acceptés le lisent. Je peux tout supprimer quand je veux.</p></details>` : ""}`;
}
/* dit seulement ce que je sais : Google a accepté l'envoi, ou non. Je ne peux pas savoir s'il est arrivé. */
const mbWait = () => {
  const at = MB.s.mailAt, from = `noreply@${MB_CFG.project}.firebaseapp.com`;
  return `<h2>Confirme ton adresse</h2>${at ? `<p>Google a accepté l'envoi à ${new Date(at).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })}, pour :</p><p class="mb-ad">${esc(MB.s.email)}</p><p>Ouvre l'e-mail et touche le lien, puis reviens ici.</p>` : `<p>Cette adresse n'est pas encore confirmée :</p><p class="mb-ad">${esc(MB.s.email)}</p><p>Touche le bouton pour recevoir le lien.</p>`}
  <p class="mb-e" role="alert">${esc(MB.err)}</p>${MB.msg ? `<p class="mb-m" role="status">${esc(MB.msg)}</p>` : ""}
  <div class="actions">${at ? `<button type="button" class="btn red" data-mba="again" ${MB.busy ? "disabled" : ""}>C'est fait</button><button type="button" class="btn" data-mba="mail" ${MB.busy ? "disabled" : ""}>Renvoyer l'e-mail</button>` : `<button type="button" class="btn red" data-mba="mail" ${MB.busy ? "disabled" : ""}>Envoyer l'e-mail</button><button type="button" class="btn" data-mba="again" ${MB.busy ? "disabled" : ""}>J'ai déjà confirmé</button>`}<button type="button" class="btn ghost" data-mba="wrong">Changer d'adresse</button></div>
  <details ${at ? "open" : ""}><summary>Je ne trouve pas l'e-mail</summary><ol class="mb-ol"><li>Ouvre la boîte de <b>cette adresse exactement</b>. Si tu as plusieurs comptes Gmail, touche ta photo en haut à droite pour changer.</li><li>Dans Gmail, cherche <b>in:anywhere ${esc(MB_CFG.project)}</b>. Cette recherche regarde partout, même dans les indésirables. <button type="button" class="mb-k" data-mba="find">Copier la recherche</button></li><li>Autre boîte : cherche <b>${esc(from)}</b>, et regarde dans les indésirables.</li><li>Rien après 5 minutes ? Touche « Renvoyer », et ouvre le dernier e-mail reçu. Sinon, touche « Changer d'adresse ».</li></ol></details>`;
};
/* une faute de frappe dans l'adresse, et l'e-mail part chez quelqu'un d'autre ou nulle part */
const MB_DOM = ["gmail.com", "hotmail.com", "hotmail.fr", "outlook.com", "outlook.fr", "yahoo.com", "yahoo.fr", "icloud.com", "live.com", "live.fr", "mail.com", "ymail.com"];
function mbTypo(mail) {
  const [a, d] = mail.split("@"); if (!d || MB_DOM.includes(d)) return "";
  const dist = (x, y) => { const m = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)]); for (let k = 1; k <= y.length; k++) m[0][k] = k; for (let i = 1; i <= x.length; i++) for (let k = 1; k <= y.length; k++) { m[i][k] = Math.min(m[i - 1][k] + 1, m[i][k - 1] + 1, m[i - 1][k - 1] + (x[i - 1] === y[k - 1] ? 0 : 1)); if (i > 1 && k > 1 && x[i - 1] === y[k - 2] && x[i - 2] === y[k - 1]) m[i][k] = Math.min(m[i][k], m[i - 2][k - 2] + 1); } return m[x.length][y.length]; };
  const b = MB_DOM.find((x) => dist(d, x) === 1); return b ? `${a}@${b}` : "";
}
/* la scène de la page de connexion : hausse, repli, creux pris, FVG laissée, retour dedans, confirmation. C'est un dessin, pas un vrai marché. */
const MB_K = [[118, 126, 114, 124], [124, 132, 120, 130], [130, 133, 122, 126], [126, 146, 124, 144], [144, 156, 140, 153], [153, 158, 146, 149], [149, 168, 147, 165], [165, 172, 158, 161], [161, 164, 148, 150], [150, 158, 140, 144], [144, 148, 126, 130], [130, 134, 112, 118], [118, 136, 116, 132], [132, 138, 120, 124], [124, 128, 102, 116], [116, 130, 114, 128], [128, 166, 126, 162], [162, 176, 146, 172], [172, 178, 158, 162], [162, 166, 138, 150], [150, 182, 148, 178], [178, 196, 174, 192], [192, 202, 186, 199], [199, 205, 193, 203]];
function mbArt() {
  const y = (p) => Math.round((208 - p) * 36) / 10, x = (i) => 20 + i * 36, W = 900;
  return `<svg class="mb-a" viewBox="0 0 ${W} 400" aria-hidden="true">
    ${[200, 180, 160, 140, 120].map((p) => `<path d="M0 ${y(p)}H${W}" class="g"/>`).join("")}
    <g class="zz" style="--i:17"><rect x="${x(15) + 11}" y="${y(146)}" width="${W - x(15) - 11}" height="${y(130) - y(146)}" class="z"/><text x="${W - 12}" y="${y(138) + 6}" text-anchor="end">FVG</text></g>
    <g class="zz" style="--i:14"><path d="M${x(11)} ${y(112)}H${x(14) + 20}" class="l"/><text x="${x(14) + 24}" y="${y(104) + 4}">Liquidité prise</text></g>
    ${MB_K.map(([o, h, l, c], i) => `<g class="k ${c > o ? "u" : "d"}" style="--i:${i}"><path d="M${x(i)} ${y(h)}V${y(l)}"/><rect x="${x(i) - 10}" y="${y(Math.max(o, c))}" width="20" height="${Math.round(Math.abs(o - c) * 36) / 10}" rx="2"/></g>`).join("")}</svg>`;
}
function mbGateHtml() {
  const still = MB.drawn; MB.drawn = true; // le dessin s'anime une seule fois, pas à chaque erreur de saisie
  return `<section class="mb-w ${still ? "still" : ""}" id="mb"><div class="mb-b"><div class="mb-h"><span class="logo" aria-hidden="true"></span><b>JUV <i>TRADING</i></b></div>
    <div class="mb-l1"><h1>J'attends ma confirmation.</h1><p>L'espace d'entraînement Smart Money Concept de la communauté. Chacun y écrit ses règles, s'exerce et suit ses trades.</p></div>
    <div class="mb-s1">${mbArt()}<ol><li style="--i:14">Liquidité prise</li><li style="--i:17">FVG laissée</li><li style="--i:19">Retour dans la zone</li><li style="--i:20">Ma confirmation</li></ol><small>Exemple dessiné, pas un vrai marché.</small></div></div>
    <div class="mb-p"><div class="mb-i">${MB.s ? mbWait() : `<h2>${{ in: "Connexion", up: "Crée ton compte", fg: "Mot de passe oublié" }[MB.view]}</h2><p>${{ in: "Retrouve ton journal et ton entraînement.", up: "Ton journal te suivra sur tous tes appareils.", fg: "Écris ton adresse. Tu recevras un lien pour choisir un nouveau mot de passe." }[MB.view]}</p>${mbForm()}`}</div>
    <p class="mb-f">Un outil pour apprendre et suivre son plan. Ce n'est pas un conseil financier.</p></div></section>`;
}
/* qui est connecté, en bas du menu sur ordinateur */
function mbSide() {
  const el = document.getElementById("sideU"); if (!el) return;
  const s = MB.s && MB.s.role ? MB.s : null, n = s ? s.nom || s.email : ""; el.hidden = !s;
  if (s) el.innerHTML = `<a href="#${s.role === "a" ? "etudes" : "journal"}"><i aria-hidden="true">${esc(n[0].toUpperCase())}</i><span><b>${esc(n)}</b><small>${s.role === "a" ? (tbLive() ? `<em>${tbLive()} en ligne</em>` : "Responsable") : s.ac ? "Académie ouverte" : "Membre"}</small></span></a>`;
  const a = el.querySelector("a"); if (a && s && s.role === "a") a.addEventListener("click", () => { AC.tab = "mb"; AC.id = ET.id = null; if (location.hash === "#etudes") render(); });
}
/* premiers pas d'une personne qui vient de s'inscrire : disparaît quand tout est fait, ou quand elle le masque */
function mbWelcome(view, id) {
  if (!mbIs() || id !== "strategie" || DB.get("accueil", 0) || RG.open) return;
  const L = [["Choisir mes règles", "Je pars de la stratégie proposée, ou j'écris la mienne.", !!DB.get("regles", null), "rg"], ["Faire un premier entraînement", "Une situation passée, bougie par bougie.", tnAll().length > 0, "tn"], ["Noter mon premier trade", "Réel ou démo, gagné ou perdu.", getTrades().length > 0, "jo"], ["Demander l'Académie", "Les vidéos, les lives et les exercices.", MB.s.ac || MB.s.dem, "ac"]];
  const n = L.filter((x) => x[2]).length, k = L.findIndex((x) => !x[2]); if (n === L.length) return;
  const b = document.createElement("section"); b.className = "mb-go";
  b.innerHTML = `<div class="mb-gh"><div><h1>Bienvenue${MB.s.nom ? " " + esc(MB.s.nom) : ""}</h1><p>Quatre étapes pour bien démarrer. ${n ? `${n} sur 4 ${n > 1 ? "faites" : "faite"}.` : ""}</p></div><button type="button" class="btn ghost" data-go="x">Masquer</button></div><ol>${L.map((x, i) => `<li class="${x[2] ? "ok" : i === k ? "now" : ""}"><button type="button" data-go="${x[3]}"><i aria-hidden="true">${x[2] ? "✓" : i + 1}</i><b>${x[0]}</b><span>${x[2] ? "Fait" : x[1]}</span></button></li>`).join("")}</ol>`;
  view.prepend(b);
  b.addEventListener("click", (ev) => {
    const g = ev.target.closest("[data-go]"); if (!g) return; const v = g.dataset.go;
    if (v === "x") { DB.set("accueil", 1); b.remove(); }
    else if (v === "rg") document.querySelector('[data-rg="open"]').click();
    else if (v === "jo") location.hash = "journal";
    else { AC.tab = v === "ac" ? "ac" : "me"; AC.id = null; location.hash = "etudes"; }
  });
}
/* l'Académie d'une personne inscrite, tant que je ne l'ai pas acceptée */
const mbLock = () => `<section class="card mb-q" id="mb"><h2>${MB.s.dem ? "Demande envoyée" : "L'Académie s'ouvre sur demande"}</h2><p>${MB.s.dem ? "Tu verras les vidéos, les lives et les exercices ici dès que ta demande sera acceptée. Le reste de l'application est à toi en attendant." : "Les vidéos, les lives et les exercices de l'Académie sont réservés aux personnes acceptées. Tout le reste de l'application t'est déjà ouvert."}</p><p class="mb-e" role="alert">${esc(MB.err)}</p>
  <div class="actions">${MB.s.dem ? `<button type="button" class="btn" data-mba="ask2" ${MB.busy ? "disabled" : ""}>Vérifier maintenant</button>` : `<button type="button" class="btn red" data-mba="ask" ${MB.busy ? "disabled" : ""}>Demander l'accès</button>`}</div></section>`;
const mbEraseHtml = () => `<form class="fields mb-x" data-mbx><label class="field"><span>Supprimer mon compte : mon mot de passe</span><input type="password" name="pw" autocomplete="current-password" required></label><p class="mb-e" role="alert"></p><button class="btn danger" type="submit">Tout supprimer</button></form>`;
/* carte du membre, dans le Journal */
const mbCard = () => `<section class="card" id="mb" style="margin-bottom:16px"><div class="sec-head"><h2 style="margin:0">Mon compte</h2><span class="chip ${MB.s.ac ? "ok" : "dim"}">${MB.s.ac ? "Académie ouverte" : "Académie fermée"}</span></div>
  <p>${MB.s.nom ? esc(MB.s.nom) + " · " : ""}${esc(MB.s.email)}</p><p class="note">Mon journal et mes captures me suivent sur mes appareils. Mes vidéos restent sur l'appareil où je les ai enregistrées. La personne responsable voit quand je suis en ligne et la partie que j'utilise, pas ce que je note.</p>
  <div class="actions"><button type="button" class="btn" data-mba="sync">Enregistrer maintenant</button><button type="button" class="btn ghost" data-mba="out">Me déconnecter</button></div><details><summary>Supprimer mon compte et mes données</summary>${mbEraseHtml()}</details></section>`;
/* carte du responsable, dans l'Académie */
function mbBox() {
  if (!mbCfg()) return SERVED ? `<section class="card mb-c"><h2>Membres</h2><p>L'accès des membres est construit. Il reste à créer le compte Firebase et à le relier ici.</p></section>` : "";
  if (!syncable() && !mbChef()) return ""; // par le Wi-Fi sans protection, pas de mot de passe
  if (!MB.s) return `<section class="card mb-c" id="mb"><h2>${MB.view === "fg" ? "Mot de passe oublié" : "Mon compte de responsable"}</h2>${mbForm(true)}</section>`;
  if (!MB.s.ver) return `<section class="card mb-c" id="mb">${mbWait()}</section>`;
  if (!mbChef()) return `<section class="card mb-c" id="mb"><h2>Je suis responsable de l'application</h2><p>Copie ces règles de sécurité et colle-les dans Firebase (Firestore, onglet Règles), puis publie-les. Elles disent à Google que ce compte est le mien.</p><p class="mb-e" role="alert">${esc(MB.err)}</p>
    <div class="actions"><button type="button" class="btn red" data-mba="rules">Copier les règles</button><button type="button" class="btn" data-mba="again">C'est publié</button><button type="button" class="btn ghost" data-mba="out">Changer de compte</button></div></section>`;
  const d = MB.far == null ? null : mbDiff(), c = d ? d.add.length + d.mod.length + d.del.length : 0, no = getAcad().filter((x) => acOn(x) && !acShare(x)), pl = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
  return `<section class="card mb-c" id="mb"><h2>Ce que voient les membres</h2>
    <div class="mb-s"><p>${!d ? "Je regarde ce que les membres voient…" : c ? `<b>${pl(c, "changement")} pas encore envoyé${c > 1 ? "s" : ""}.</b> ${[d.add.length && `${d.add.length} à ajouter`, d.mod.length && `${d.mod.length} à corriger`, d.del.length && `${d.del.length} à retirer`].filter(Boolean).join(", ")}.` : d.n ? `Les membres voient la dernière version : ${pl(d.n, "élément")}.` : "<b>Les membres ne voient rien pour l'instant.</b>"}</p>${c ? `<button type="button" class="btn red" data-mba="send">Envoyer aux membres</button>` : ""}</div>
    ${no.length ? `<p class="mb-no"><b>Il manque un lien :</b> ${no.map((x) => `« ${esc(acName(x))} »`).join(", ")}. La vidéo est sur mon ordinateur, les membres ne peuvent pas la lire. J'ouvre l'élément pour voir quoi faire.</p>` : ""}<p class="mb-e" role="alert">${esc(MB.err)}</p>
    ${MB.old ? `<div class="mb-r"><p><b>Les règles de sécurité ont changé.</b> Copie-les, colle-les dans Firebase (Firestore, onglet Règles) à la place des anciennes, puis publie.</p><div class="actions"><button type="button" class="btn red" data-mba="rules">Copier les règles</button><button type="button" class="btn" data-mba="again">C'est publié</button></div></div>` : ""}
  </section>`;
}
function mbPaint() {
  const b = document.getElementById("mb"); if (!b) return;
  const t = document.createElement("template"); t.innerHTML = mbGate() ? mbGateHtml() : mbIs() ? (location.hash === "#etudes" ? mbLock() : mbCard()) : AC.tab === "mb" && mbChef() ? tbBox() : mbBox(); const n = t.content.firstElementChild; if (!n) return; const p = b.querySelector("#mbPw"), q = n.querySelector("#mbPw"); if (p && q) q.value = p.value; b.replaceWith(n); mbBind(n);
}
async function mbCopy(txt, ok) { try { await navigator.clipboard.writeText(txt); toast(ok); } catch (e) { const d = document.createElement("dialog"); d.className = "et-z et-hp"; d.innerHTML = `<h2>Copie ce texte</h2><textarea rows="10" readonly></textarea><div class="actions"><button class="btn">Fermer</button></div>`; d.querySelector("textarea").value = txt; d.querySelector("button").addEventListener("click", () => d.close()); d.addEventListener("close", () => d.remove()); document.body.append(d); d.showModal(); d.querySelector("textarea").select(); } }
const mbInvite = (m) => `Salut${m.nom ? " " + m.nom : ""}, ton accès à l'Académie de JUV TRADING est ouvert :\n${MB_APP}\n\nConnecte-toi avec cette adresse : ${m.mail}\nSi tu n'as pas encore de compte, touche « Inscription » avec la même adresse, puis confirme-la avec l'e-mail reçu.\n\nL'Académie est dans l'onglet Études.`;
const MB_LINK = `Voici JUV TRADING, pour tenir ton journal et t'entraîner avec tes propres règles :\n${MB_APP}\n\n1. Touche « Inscription » et crée ton compte.\n2. Ouvre l'e-mail reçu et touche le lien. Tu ne le trouves pas ? Dans Gmail, cherche : in:anywhere juv-trading\n3. Reviens dans l'application et touche « C'est fait ».\n\nTon journal est à toi : les autres ne le voient pas. Pour les cours, demande l'accès dans Études, puis Académie.`;
async function mbList() {
  const get = async (c) => (await mbAll(c)).map((d) => ({ mail: decodeURIComponent(d.name.split("/").pop()), ...mbRead(d) })).sort((a, b) => (a.at || 0) - (b.at || 0));
  try { MB.list = await get("membres"); MB.old = false; MB.dem = (await get("demandes").catch((e) => { if (e.code !== 403) throw e; MB.old = true; return []; })).filter((x) => !MB.list.some((m) => m.mail === x.mail)); MB.err = ""; } catch (e) { MB.list = MB.list || []; MB.err = e.message + "."; }
  const t = document.querySelector('[data-act="mb"] em'); if (t) { t.textContent = (MB.dem || []).length || ""; t.hidden = !(MB.dem || []).length; }
}
async function mbRun(fn) { if (MB.busy) return; MB.busy = true; MB.err = ""; MB.msg = ""; try { await fn(); } catch (e) { MB.err = e.message + "."; } MB.busy = false; mbPaint(); }
const mbVerify = async () => { await mbAuth("sendOobCode", { requestType: "VERIFY_EMAIL", idToken: await mbTok() }); MB.s.mailAt = Date.now(); mbSave(); };
function mbBind(box) {
  if (!box) return;
  const A = {
    again: () => mbRun(async () => { MB.s.role = await mbRole(); mbSave(); if (MB.s.role) { location.reload(); return; } MB.err = MB.s.ver ? (SERVED ? "Google ne reconnaît pas encore ce compte. Attends une minute, puis réessaie" : "Réessaie dans un instant") + "." : "Adresse pas encore confirmée."; }),
    mail: () => mbRun(async () => {
      const w = 60 - Math.floor((Date.now() - (MB.s.mailAt || 0)) / 1000), re = !!MB.s.mailAt; if (w > 0) throw new Error(`Attends encore ${w} seconde${w > 1 ? "s" : ""} avant de renvoyer`);
      await mbVerify(); MB.msg = re ? "Nouvel envoi accepté." : "Envoi accepté.";
    }), out: mbOut, find: () => mbCopy(`in:anywhere ${MB_CFG.project}`, "Copié. Colle-le dans la recherche de Gmail."), wrong: () => { MB.mail = MB.s.email; MB.nom = MB.s.nom || MB.nom; MB.s = null; mbSave(); MB.view = SERVED ? "in" : "up"; MB.err = MB.msg = ""; mbPaint(); }, link: () => mbCopy(MB_LINK, "Lien copié. Colle-le dans Telegram."),
    ask: () => mbRun(async () => { await mbPut(["demandes", MB.s.email], { nom: (MB.s.nom || "").slice(0, 60), at: Date.now() }); MB.s.dem = true; mbSave(); }),
    ask2: () => mbRun(async () => { await mbCheck(); if (!MB.s.ac) throw new Error(MB.s.dem ? "Pas encore acceptée" : "Demande refusée. Tu peux en parler à la personne responsable"); }),
    sync: async () => { await mbSync(); toast(MB.serr ? MB.serr + "." : "Enregistré dans ton compte."); },
    tb: () => mbRun(async () => { TB.old = false; await Promise.all([tbLoad(true), mbList()]); if (TB.old || MB.old) throw new Error("Google n'a pas encore les nouvelles règles. Attends une minute, puis réessaie"); }),
    rules: () => mbCopy(MB_RULES.replace("MON_UID", MB.s.uid), "Règles copiées."), send: () => mbRun(mbSend),
  };
  box.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b || b.disabled) return; const d = b.dataset;
    if (d.mba === "eye") { const i = box.querySelector("#mbPw"), on = i.type === "password"; i.type = on ? "text" : "password"; b.textContent = on ? "Masquer" : "Afficher"; b.setAttribute("aria-pressed", on); }
    else if (d.mba) A[d.mba]();
    else if (d.mbv) { const i = box.querySelector('[name="email"]'); if (i) MB.mail = i.value; MB.view = d.mbv; MB.err = MB.msg = ""; mbPaint(); }
    else if (d.mbi) mbCopy(mbInvite(MB.list.find((m) => m.mail === d.mbi)), "Invitation copiée. Colle-la dans Telegram.");
    else if (d.mby || d.mbz) mbRun(async () => { const m = MB.dem.find((x) => x.mail === (d.mby || d.mbz)); if (d.mby) await mbPut(["membres", m.mail], { nom: m.nom || "", at: Date.now() }); await mbDel("demandes", m.mail); await mbList(); toast(d.mby ? "Accès ouvert. L'Académie s'affichera chez cette personne." : "Demande refusée."); });
    else if (d.tbo) mbRun(async () => { const m = tbAll().find((x) => x.mail === d.tbo); await mbPut(["membres", m.mail], { nom: (m.nom || "").slice(0, 60), at: Date.now() }); await mbList(); toast("L'Académie est ouverte pour cette personne."); });
    else if (d.mbr) { const m = MB.list.find((x) => x.mail === d.mbr); if (confirm(`Retirer ${m.nom || m.mail} ? Cette personne ne verra plus l'Académie. Elle garde son compte et son journal.`)) mbRun(async () => { await mbDel("membres", m.mail); await mbList(); }); }
  });
  box.addEventListener("submit", (ev) => {
    ev.preventDefault(); const f = ev.target, d = f.dataset;
    if ("mbf" in d) {
      const email = mbMail(f.email.value), pw = f.pw ? f.pw.value : ""; MB.mail = email; const nom = f.nom ? f.nom.value.trim() : ""; if (f.nom) MB.nom = nom;
      const bad = !/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email) ? "Écris une adresse e-mail valable" : MB.view === "up" && !nom ? "Écris ton prénom" : MB.view === "up" && pw.length < 8 ? "Choisis un mot de passe de 8 caractères ou plus" : MB.view === "in" && !pw ? "Écris ton mot de passe" : "";
      if (bad) { MB.err = bad + "."; mbPaint(); return; }
      const ty = MB.view === "up" && MB.typo !== email ? mbTypo(email) : ""; if (ty) { MB.typo = email; MB.err = `Est-ce que tu veux dire ${ty} ? Corrige ton adresse. Si elle est juste, touche encore « Créer mon compte ».`; mbPaint(); return; }
      mbRun(async () => {
        if (MB.view === "fg") { await mbAuth("sendOobCode", { requestType: "PASSWORD_RESET", email }).catch((e) => { if (e.c !== "EMAIL_NOT_FOUND") throw e; }); MB.view = "in"; MB.msg = "Si un compte existe avec cette adresse, un e-mail vient de partir."; return; }
        const up = MB.view === "up", j = await mbAuth(up ? "signUp" : "signInWithPassword", { email, password: pw, returnSecureToken: true });
        if (up) await mbAuth("update", { idToken: j.idToken, displayName: nom, returnSecureToken: false }).catch(() => {});
        await mbEnter(j); MB.view = "in";
        if (up) await mbVerify(); if (MB.s.role) location.reload();
      });
    } else if ("mbn" in d) {
      const mail = mbMail(f.mail.value), nom = f.nom.value.trim();
      if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(mail)) { MB.err = "Écris une adresse e-mail valable."; mbPaint(); return; }
      mbRun(async () => { await mbPut(["membres", mail], { nom, at: Date.now() }); await mbList(); toast("Accès à l'Académie ouvert. Copie son invitation."); });
    } else if ("mbx" in d) {
      if (!confirm("Supprimer ton compte, ton journal, tes captures et tes vidéos sur cet appareil ? Ce n'est pas réversible.")) return;
      const b = f.querySelector("button"), e = f.querySelector(".mb-e"); b.disabled = true; e.textContent = "";
      mbErase(f.pw.value).catch((x) => { MB.off = false; b.disabled = false; e.textContent = x.message + "."; });
    }
  });
}
/* ouvre la carte du responsable : la liste et l'état de l'envoi arrivent ensuite */
async function mbOpen(box) { mbBind(box.querySelector("#mb")); if (mbChef() && !MB.busy) { const l = MB.list, f = MB.far; await Promise.all([l ? 0 : mbList(), f != null ? 0 : mbAcad().catch((e) => { MB.err = e.message + "."; })]); if (!l || f == null) mbPaint(); } }
function mbDraw(view) { document.title = "Connexion · Juv Trading"; document.body.classList.add("mb-off"); view.innerHTML = mbGateHtml(); mbBind(view.querySelector("#mb")); }
