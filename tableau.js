/* Tableau de bord du responsable : qui est en ligne, sur quelle partie de l'application, et quand chacun est venu.
   Chaque personne inscrite écrit une seule petite fiche (presence/{uid}) : la partie ouverte et ses minutes par jour.
   Jamais ce qu'elle note : ni trade, ni texte, ni règle. Les règles de Google empêchent les autres membres de la lire. */
"use strict";

const PZ = { t: 0, tm: null, on: false, day: {}, n: 1, ready: false, no: false, last: "", act: Date.now(), at: 0 };
const PZ_BEAT = 120000, PZ_LIVE = 200000, PZ_IDLE = 15 * 60000, PZ_LONG = 120 * 60000, PZ_RETRY = 5 * 60000; // un signe toutes les 2 min ; sans geste depuis 15 min, la personne n'est plus là
/* ce que la personne fait, en quelques mots */
function pzDoing() {
  if (typeof VX !== "undefined" && VX.rec) return "Filme son écran";
  if (SES.open) return "En mode session";
  const id = current();
  if (id === "etudes") {
    if (TN.on) return "S'entraîne bougie par bougie";
    if (ET.id) return "Travaille sur une étude";
    if (AC.tab === "co") return "Dans la Communauté";
    if (AC.tab !== "ac") return "Dans ses études";
    const x = AC.id && acGet(AC.id); return x ? `Académie : ${acName(x)}`.slice(0, 100) : MB.s.ac ? "Dans l'Académie" : "Devant l'Académie, pas encore ouverte";
  }
  if (id === "journal") return J.view === "edit" ? "Note un trade" : "Dans son journal";
  if (id === "strategie") return RG.open ? "Choisit ses règles" : "Lit sa stratégie";
  return { semaine: "Prépare sa semaine", preparation: "Prépare sa journée", checklist: "Remplit sa checklist", stats: "Regarde ses résultats", calendrier: "Regarde le calendrier", analyse: "Regarde l'Analyse" }[id] || "Dans l'application";
}
/* regarder une vidéo ou s'entraîner demande peu de gestes */
const pzMax = () => (current() === "etudes" && (TN.on || AC.id || ET.id) ? PZ_LONG : PZ_IDLE);
function pzCount() { const n = Date.now(), d = isoToday(); if (PZ.on && PZ.at) PZ.day[d] = (PZ.day[d] || 0) + Math.min(n - PZ.at, PZ_BEAT * 1.5) / 60000; PZ.at = n; }
async function pzSend(on) {
  if (!mbIs() || MB.off || PZ.no || !PZ.ready) return;
  pzCount(); PZ.on = on; PZ.t = Date.now(); PZ.last = pzDoing();
  const keep = Object.keys(PZ.day).sort().slice(-14), m = JSON.stringify(Object.fromEntries(keep.map((k) => [k, Math.round(PZ.day[k] * 10) / 10])));
  const o = { nom: (MB.s.nom || "").slice(0, 80), mail: MB.s.email, p: PZ.last, on: on ? 1 : 0, d: matchMedia("(pointer: coarse)").matches ? "Téléphone" : "Ordinateur", m, n: PZ.n };
  try { await mbFs(`${mbRoot()}:commit`, { method: "POST", keepalive: true, body: JSON.stringify({ writes: [{ update: { name: mbName("presence", MB.s.uid), fields: mbFields(o) }, updateTransforms: [{ fieldPath: "s", setToServerValue: "REQUEST_TIME" }] }] }) }); }
  catch (e) { if (e.code === 403) pzWait(); }
}
/* les règles ne le permettent pas encore : l'application marche sans, et réessaie toute seule plus tard */
function pzWait() { PZ.no = true; PZ.on = false; setTimeout(() => { PZ.no = false; if (!PZ.ready) pzStart(); else if (!document.hidden) pzSend(true); }, PZ_RETRY); }
/* après un changement d'écran : un seul envoi, un peu plus tard */
function pzSoon() {
  if (!mbIs() || !PZ.ready || PZ.no) return;
  clearTimeout(PZ.tm); PZ.tm = setTimeout(() => { if (!document.hidden && (!PZ.on || pzDoing() !== PZ.last)) pzSend(true); }, Math.max(4000, 15000 - (Date.now() - PZ.t)));
}
async function pzStart() {
  if (!mbIs() || PZ.ready) return;
  try { const d = await mbGet("presence", MB.s.uid), v = d && mbRead(d); if (v) { try { PZ.day = JSON.parse(v.m) || {}; } catch (e) { PZ.day = {}; } PZ.n = (v.n || 0) + 1; } } catch (e) { if (e.code === 403) { pzWait(); return; } }
  PZ.ready = true; if (!document.hidden) pzSend(true);
  const act = () => { const n = Date.now(), back = n - PZ.act > PZ_IDLE; PZ.act = n; if (back && !PZ.on) pzSend(true); };
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach((k) => document.addEventListener(k, act, { passive: true }));
  document.addEventListener("click", pzSoon); window.addEventListener("hashchange", pzSoon);
  document.addEventListener("visibilitychange", () => { if (document.hidden) { if (PZ.on) pzSend(false); } else { PZ.act = Date.now(); PZ.at = 0; pzSoon(); } });
  window.addEventListener("pagehide", () => { if (PZ.on) pzSend(false); });
  setInterval(() => { if (document.hidden || !PZ.on) return; pzSend(Date.now() - PZ.act < pzMax()); }, PZ_BEAT);
}
/* dit une fois à chaque personne ce que le responsable voit */
const PZ_TXT = "La personne responsable voit quand tu es en ligne, combien de temps tu restes et la partie de l'application que tu utilises. Elle ne voit pas ton journal, tes trades ni tes notes.";
function pzNote(view) {
  if (!mbIs() || DB.get("vuPresence", 0) || view.querySelector(".tb-i")) return;
  const b = document.createElement("section"); b.className = "tb-i"; b.innerHTML = `<p>${PZ_TXT}</p><button type="button" class="btn">Compris</button>`;
  b.querySelector("button").addEventListener("click", () => { DB.set("vuPresence", 1); b.remove(); }); view.prepend(b);
}

/* ── côté responsable ── */
const TB = { L: null, far: "", now: 0, at: 0, err: "", busy: false };
/* seulement les fiches qui ont bougé depuis la dernière fois : la limite gratuite compte chaque lecture */
async function tbLoad(all) {
  if (!mbChef() || TB.busy) return; TB.busy = true;
  try {
    const f = all ? "" : TB.far, t0 = Date.now();
    const R = await mbFs(`${mbRoot()}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "presence" }], ...(f ? { where: { fieldFilter: { field: { fieldPath: "s" }, op: "GREATER_THAN", value: { timestampValue: f } } } } : {}), orderBy: [{ field: { fieldPath: "s" } }] } }) });
    const M = new Map(all || !TB.L ? [] : TB.L.map((x) => [x.id, x]));
    R.filter((r) => r.document).forEach((r) => { const v = mbRead(r.document); let m = {}; try { m = JSON.parse(v.m) || {}; } catch (e) { /* fiche illisible */ } M.set(r.document.name.split("/").pop(), { ...v, m, id: r.document.name.split("/").pop(), ts: Date.parse(v.s) || 0 }); if (v.s > TB.far) TB.far = v.s; });
    const rt = R.map((r) => r.readTime).filter(Boolean).pop(); if (rt) TB.now = Date.parse(rt) - t0; // écart entre l'heure de Google et celle de cet appareil
    TB.L = [...M.values()]; TB.at = Date.now(); TB.err = ""; TB.old = false;
  } catch (e) { if (e.code === 403) TB.old = true; else TB.err = e.message + "."; TB.L = TB.L || []; }
  TB.busy = false; tbPaint(); mbSide();
}
const tbNow = () => Date.now() + TB.now;
const tbOn = (x) => x.on === 1 && tbNow() - x.ts < PZ_LIVE;
const tbLive = () => (TB.L || []).filter(tbOn).length;
const tbDay = (n) => isoToday(-n);
const tbMin = (x, n) => { let s = 0; for (let i = 0; i < n; i++) s += +((x.m || {})[tbDay(i)] || 0); return s; };
const tbDur = (m) => { m = Math.round(m); return m < 1 ? "moins d'une minute" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? " " + String(m % 60).padStart(2, "0") : ""}`; };
function tbAgo(t) {
  const m = Math.round((tbNow() - t) / 60000), iso = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d), h = new Intl.DateTimeFormat("fr-CA", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t).replace(/\s*h\s*/, ":"), d = iso(t);
  return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : d === tbDay(0) ? `aujourd'hui à ${h}` : d === tbDay(1) ? `hier à ${h}` : `${dateFr(d)} à ${h}`;
}
/* toutes les personnes connues : celles qui ont ouvert l'application, celles que j'ai acceptées, celles qui demandent */
function tbAll() {
  const M = new Map((TB.L || []).map((x) => [x.mail, { ...x }])), add = (m, k) => { const x = M.get(m.mail) || { mail: m.mail, nom: m.nom, ts: 0, m: {} }; x[k] = true; if (!x.nom) x.nom = m.nom; M.set(m.mail, x); };
  (MB.list || []).forEach((m) => add(m, "ac")); (MB.dem || []).forEach((m) => add(m, "dem"));
  return [...M.values()].sort((a, b) => tbOn(b) - tbOn(a) || !!b.dem - !!a.dem || b.ts - a.ts || String(a.nom || a.mail).localeCompare(b.nom || b.mail));
}
function tbRow(x) {
  const on = tbOn(x), n = x.nom || x.mail, w = tbMin(x, 7), max = 60;
  const bars = x.ts ? `<span class="tb-w" role="img" aria-label="${w ? tbDur(w) : "Rien"} sur 7 jours">${[6, 5, 4, 3, 2, 1, 0].map((i) => { const v = +((x.m || {})[tbDay(i)] || 0); return `<i class="${v ? "on" : ""}" style="height:${v ? Math.round(5 + 19 * Math.min(1, v / max)) : 3}px" title="${dateFr(tbDay(i))} : ${v ? tbDur(v) : "rien"}"></i>`; }).join("")}</span><small>${w ? `${tbDur(w)} en 7 jours` : "Rien en 7 jours"}</small>` : "";
  return `<li class="${on ? "on" : ""}"><i class="tb-a" aria-hidden="true">${esc(n[0].toUpperCase())}</i>
    <div class="tb-p"><b>${esc(n)}</b><span class="tb-d">${on ? `<em>En ligne</em> · ${esc(x.p || "")}` : x.ts ? `Dernière visite ${tbAgo(x.ts)}${x.p ? ` · ${esc(x.p)}` : ""}` : TB.old ? "Présence inconnue : règles à publier dans Firebase" : "Pas encore de signal. Si cette personne est inscrite, elle doit fermer puis rouvrir l'application."}</span><small>${esc(x.mail)}${x.d ? ` · ${esc(x.d)}` : ""}</small></div>
    <div class="tb-t">${bars}</div>
    <div class="tb-b">${x.dem ? `<button type="button" class="btn red" data-mby="${esc(x.mail)}">Accepter</button><button type="button" class="btn ghost" data-mbz="${esc(x.mail)}">Refuser</button>` : x.ac ? `<span class="chip ok">Académie</span>${x.ts ? "" : `<button type="button" class="btn" data-mbi="${esc(x.mail)}">Copier l'invitation</button>`}<button type="button" class="btn ghost" data-mbr="${esc(x.mail)}">Retirer</button>` : `<button type="button" class="btn" data-tbo="${esc(x.mail)}">Ouvrir l'Académie</button>`}</div></li>`;
}
const tbNums = () => { const L = TB.L || [], c = (n) => L.filter((x) => tbMin(x, n) > 0 || tbNow() - x.ts < (n - 1) * 864e5).length; return `<div class="tb-n" id="tbN">${[["En ligne", tbLive(), "live"], ["Aujourd'hui", L.filter((x) => tbMin(x, 1) > 0 || tbOn(x)).length], ["7 jours", c(7)], ["Au total", tbAll().length]].map(([n, v, k]) => `<div class="${k && v && !TB.old ? "live" : ""}"><b>${TB.old && n !== "Au total" ? "–" : TB.L ? v : "…"}</b><span>${n}</span></div>`).join("")}</div>`; };
const tbList = () => { const A = tbAll(); return `<div id="tbL">${!TB.L ? `<p class="note">Je charge la liste…</p>` : A.length ? `<ul class="tb-l">${A.map(tbRow).join("")}</ul>` : `<p class="note">Personne pour l'instant. Copie le lien d'inscription et envoie-le à ta communauté.</p>`}</div>`; };
const tbOldMsg = () => `<div class="mb-r"><p><b>Les règles de sécurité ont changé.</b> Copie-les, colle-les dans Firebase (Firestore, onglet Règles) à la place des anciennes, puis publie. Ensuite, je verrai qui est en ligne.</p><div class="actions"><button type="button" class="btn red" data-mba="rules">Copier les règles</button><button type="button" class="btn" data-mba="tb">C'est publié</button></div></div>`;
const tbBox = () => `<div id="mb">${TB.old || MB.old ? `<section class="card mb-c">${tbOldMsg()}</section>` : ""}${tbNums()}<section class="card tb-c"><div class="sec-head"><h2>Les personnes</h2><small id="tbAt">${tbStamp()}</small></div><p class="mb-e" role="alert">${esc(MB.err || TB.err)}</p>${tbList()}
    <p class="note">Une personne apparaît ici quand elle ouvre l'application avec son compte. Je vois la partie qu'elle utilise, jamais ce qu'elle note.</p></section>
  <section class="card mb-c"><h2>Ouvrir l'Académie à quelqu'un</h2><p class="note">Avec son adresse, même avant son inscription.</p><form class="mb-n" data-mbn novalidate><label class="field"><span>Prénom</span><input type="text" name="nom" maxlength="60" autocomplete="off"></label><label class="field"><span>Adresse e-mail</span><input type="email" name="mail" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false"></label><button class="btn" type="submit">Ajouter</button></form></section></div>`;
const tbStamp = () => (TB.at ? `Mis à jour ${new Date(TB.at).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : "");
const tbPage = () => `${pageHead("Études", "Mes membres", "Qui est là, et ce que chacun fait dans l'application.", `<div class="actions" style="margin:0"><button type="button" class="btn" data-tbk="link">Copier le lien d'inscription</button><button type="button" class="btn ghost" data-tbk="out">Me déconnecter</button></div>`)}${acTabs()}${tbBox()}`;
/* seulement les chiffres et la liste : le formulaire en cours de saisie ne bouge pas */
function tbPaint() {
  const l = document.getElementById("tbL"); if (!l) return; if (TB.old && !document.querySelector("#mb .mb-r")) { mbPaint(); return; }
  if (l.contains(document.activeElement)) { const k = document.activeElement.dataset, q = Object.keys(k)[0], v = k[q]; l.outerHTML = tbList(); const b = q && document.querySelector(`#tbL [data-${q}="${CSS.escape(v)}"]`); if (b) b.focus({ preventScroll: true }); } else l.outerHTML = tbList();
  document.getElementById("tbN").outerHTML = tbNums(); document.getElementById("tbAt").textContent = tbStamp();
}
function tbBind(view) {
  mbBind(view.querySelector("#mb"));
  view.querySelectorAll("[data-tbk]").forEach((b) => b.addEventListener("click", () => (b.dataset.tbk === "link" ? mbCopy(MB_LINK, "Lien copié. Colle-le dans Telegram.") : mbOut())));
  tbLoad(!TB.L); if (!MB.list) mbList().then(tbPaint);
}
const tbSeen = () => !!document.getElementById("tbL");
document.addEventListener("juv:ready", () => {
  if (!MB.s) return;
  if (mbIs()) setTimeout(pzStart, 1500);
  if (mbChef()) { setTimeout(() => tbLoad(true), 2500); let n = 0; setInterval(() => { if (document.hidden) return; n++; if (tbSeen() || n % 6 === 0) tbLoad(); }, 20000); document.addEventListener("visibilitychange", () => { if (!document.hidden && tbSeen()) tbLoad(); }); }
});
