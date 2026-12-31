/* La Communauté : une analyse ou une question, et des commentaires. Rien d'automatique : le journal n'y entre jamais.
   Seules les personnes acceptées et le responsable lisent et écrivent ; ce sont les règles de Google (MB_RULES) qui l'imposent, pas cet écran.
   On signe avec un pseudo : l'adresse e-mail et le prénom ne partent jamais. */
"use strict";

const CO = { L: null, end: true, k: "", m: "", id: null, x: null, R: null, n: {}, img: {}, me: undefined, bl: null, sig: null, old: false, err: "", busy: false, form: null, txt: "", ask: false, neuf: 0, at: 0, run: 0 };
const CO_PAGE = 20, CO_IMG = 380000, CO_RX = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, CO_NOM = /^[A-Za-z0-9_]{3,20}$/;
const CO_WHY = ["Signal ou copie de trade", "Manque de respect", "Publicité ou arnaque", "Autre raison"];
const coIn = () => mbChef() || (mbIs() && !!MB.s.ac);
const coHere = () => location.hash === "#etudes" && AC.tab === "co" && !ET.id && !TN.on;
const coDraw = () => { if (coHere()) etRefresh(); };
const coF = () => ({ k: "a", m: "", d: "", t: "", x: "", img: "" });
const coId = (d) => d.name.split("/").pop();
const coDoc = (d) => { const v = mbRead(d); if (v.m && !MK.some((k) => k.id === v.m)) v.m = ""; /* un marché inventé ne s'affiche pas */ return { ...v, id: coId(d), ts: Date.parse(v.s) || Date.now() }; };
function coAgo(t) {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000)); if (m < 1) return "à l'instant"; if (m < 60) return `il y a ${m} min`; if (m < 1440) return `il y a ${Math.floor(m / 60)} h`;
  return m < 10080 ? `il y a ${Math.floor(m / 1440)} j` : new Date(t).toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric" });
}

/* ── appels ── */
const coW = (f, op, v) => ({ fieldFilter: { field: { fieldPath: f }, op, value: v } });
async function coQ(c, q) { return (await mbFs(`${mbRoot()}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: c }], ...q } }) })).filter((r) => r.document).map((r) => coDoc(r.document)); }
const coNew = (s, d) => ({ orderBy: [{ field: { fieldPath: "s" }, direction: "DESCENDING" }], limit: CO_PAGE, ...(s ? { startAt: { values: [{ timestampValue: s }], before: false } } : {}), ...d });
const coCommit = (writes) => mbFs(`${mbRoot()}:commit`, { method: "POST", body: JSON.stringify({ writes }) });
const CO_T = { updateTransforms: [{ fieldPath: "s", setToServerValue: "REQUEST_TIME" }] };
const coAdd = (p, o, stamp = true) => ({ update: { name: mbName(...p), fields: mbFields(o) }, currentDocument: { exists: false }, ...(stamp ? CO_T : {}) });
/* ma fiche dit quel est mon dernier envoi : un seul à la fois, et jamais deux de suite trop vite */
const coMine = (id) => ({ update: { name: mbName("profils", MB.s.uid), fields: mbFields({ l: id }) }, updateMask: { fieldPaths: ["l"] }, currentDocument: { exists: true }, ...CO_T });
const coSign = () => ({ u: MB.s.uid, n: CO.me.nom, r: mbChef() ? 1 : 0 });
async function coMe() { if (CO.me === undefined) { const d = await mbGet("profils", MB.s.uid); CO.me = d ? mbRead(d) : null; } return CO.me; }
/* Google a dit non : la vraie raison, si je peux la connaître */
async function coNo(e) {
  if (e.code !== 403) return e.message + ".";
  const b = await mbGet("bloques", MB.s.uid).catch(() => null);
  return b ? "Tes publications sont suspendues. Tu peux encore lire. Parles-en à la personne responsable." : "Envoi refusé. Attends quelques secondes entre deux messages, puis réessaie.";
}
async function coCount(L) {
  await Promise.all(L.filter((x) => CO.n[x.id] == null).map(async (x) => {
    try { const r = await mbFs(`${mbRoot()}:runAggregationQuery`, { method: "POST", body: JSON.stringify({ structuredAggregationQuery: { structuredQuery: { from: [{ collectionId: "salonrep" }], where: coW("p", "EQUAL", { stringValue: x.id }) }, aggregations: [{ alias: "n", count: {} }] } }) }); CO.n[x.id] = +r[0].result.aggregateFields.n.integerValue; } catch (e) { return; }
    const el = document.querySelector(`[data-con="${CSS.escape(x.id)}"]`); if (el) el.textContent = coNb(x);
  }));
}
const coNb = (x) => { const n = CO.n[x.id]; return n == null ? "Commentaires" : n ? `${n} commentaire${n > 1 ? "s" : ""}` : "Aucun commentaire"; };
async function coLoad(more) {
  if (!coIn() || CO.busy) return; CO.busy = true; CO.err = "";
  try {
    const L = await coQ("salon", coNew(more && CO.L.length ? CO.L[CO.L.length - 1].s : ""));
    CO.L = more ? [...CO.L, ...L.filter((x) => !CO.L.some((y) => y.id === x.id))] : L; CO.end = L.length < CO_PAGE; CO.old = false; CO.at = Date.now();
    if (!more) { CO.n = {}; if (L[0]) DB.set("coVu", L[0].s); coBadge(0); }
    await coMe();
    if (mbChef()) [CO.sig, CO.bl] = await Promise.all([coQ("signale", { orderBy: [{ field: { fieldPath: "s" } }], limit: 50 }), mbAll("bloques").then((D) => D.map(coDoc))]);
    coCount(L);
  } catch (e) { if (e.code === 403) CO.old = true; else CO.err = e.message + "."; CO.L = CO.L || []; }
  CO.busy = false; if (!CO.form && !CO.id) coDraw();
}
async function coRep(id) {
  const n = ++CO.run;
  try { const R = await coQ("salonrep", { where: coW("p", "EQUAL", { stringValue: id }), limit: 300 }); if (n !== CO.run || CO.id !== id) return; CO.R = R.sort((a, b) => a.ts - b.ts); CO.n[id] = R.length; } catch (e) { if (n !== CO.run || CO.id !== id) return; CO.R = CO.R || []; toast(e.message + "."); }
  coReps();
}
async function coPic(id) {
  if (CO.img[id] === undefined) CO.img[id] = mbGet("salonimg", id).then((d) => { const v = d && mbRead(d).v; return CO_RX.test(v || "") ? v : ""; }).catch(() => { delete CO.img[id]; return ""; });
  return CO.img[id];
}
function coPics(box) {
  const see = new IntersectionObserver((E) => E.forEach(async (e) => { if (!e.isIntersecting) return; see.unobserve(e.target); const s = await coPic(e.target.dataset.cop); if (s) { e.target.style.backgroundImage = `url("${s}")`; e.target.classList.add("on"); } else e.target.textContent = "Image indisponible"; }), { rootMargin: "300px" });
  box.querySelectorAll("[data-cop]").forEach((el) => see.observe(el));
}
/* les nouvelles publications, dites par une pastille sur l'onglet */
function coBadge(n) {
  CO.neuf = n; const t = document.querySelector('[data-act="co"] em'); if (t) { t.textContent = n || ""; t.hidden = !n; }
  const a = document.querySelector('.tab[href="#etudes"]'); if (a) a.classList.toggle("co-new", n > 0);
}
async function coNews() {
  if (!coIn() || MB.off || document.hidden) return; const v = DB.get("coVu", "");
  try { const L = await coQ("salon", { ...(v ? { where: coW("s", "GREATER_THAN", { timestampValue: v }) } : {}), ...coNew("", { limit: 10 }) }); coBadge(L.filter((x) => x.u !== MB.s.uid).length); } catch (e) { /* pas de réseau, ou règles pas encore publiées */ }
}
document.addEventListener("juv:ready", () => { if (!MB.s) return; setTimeout(coNews, 5000); setInterval(coNews, 10 * 60000); setInterval(() => { if (coHere() && CO.id && CO.x && !document.hidden) coRep(CO.id); }, 60000); });

/* ── écrans ── */
const coWho = (x, who) => `<span class="co-w"><i class="${x.r ? "r" : ""}" aria-hidden="true">${esc((x.n || "?")[0].toUpperCase())}</i><span><b>${esc(x.n)}</b>${x.r ? `<em>Responsable</em>` : ""}<small>${coAgo(x.ts)}${who && x.u === MB.s.uid ? " · moi" : ""}</small></span></span>`;
const coTag = (x) => `<span class="co-t">${x.m ? `${viBadge(x.m)}<b>${esc(x.m)}</b>` : ""}${x.k === "q" ? `<span class="chip">Question</span>` : x.d ? `<span class="chip ${x.d === "Achat" ? "ok" : "red"}">${x.d === "Achat" ? "Idée d'achat" : "Idée de vente"}</span>` : ""}</span>`;
const coCard = (x) => `<button type="button" class="card co-c" data-coo="${esc(x.id)}">${coWho(x)}${coTag(x)}<strong>${esc(x.t)}</strong><span class="co-x">${esc(x.x)}</span>${x.g ? `<span class="co-i" data-cop="${esc(x.id)}"></span>` : ""}<span class="co-n">${svg("journal")}<span data-con="${esc(x.id)}">${coNb(x)}</span></span></button>`;
const coOld = () => (mbChef() ? `<section class="card co-o"><h2>Il reste une étape pour ouvrir la Communauté</h2><p>Copie les nouvelles règles, colle-les dans Firebase (Firestore, onglet Règles) à la place des anciennes, puis publie.</p><div class="actions"><button type="button" class="btn red" data-coa="rules">Copier les règles</button><button type="button" class="btn" data-coa="load">C'est publié</button></div></section>` : `<section class="card empty"><h2>La Communauté ouvre bientôt</h2><p>Il reste un réglage à faire du côté de la personne responsable.</p></section>`);
function coMod() {
  if (!mbChef() || (!(CO.sig || []).length && !(CO.bl || []).length)) return "";
  const G = new Map(); (CO.sig || []).forEach((s) => G.set(s.i, [...(G.get(s.i) || []), s]));
  return `<section class="card co-m"><h2>Modération</h2>${[...G].map(([i, L]) => `<div class="co-s"><p><b>${esc([...new Set(L.map((s) => s.w))].join(", "))}</b><small>${L.length} signalement${L.length > 1 ? "s" : ""} · ${L[0].c === "salon" ? "publication" : "commentaire"} · ${coAgo(L[L.length - 1].ts)}</small></p><div class="actions"><button type="button" class="btn" data-coo="${esc(L[0].p)}">Voir</button><button type="button" class="btn ghost" data-cok="${esc(i)}">C'est correct</button></div></div>`).join("")}
    ${(CO.bl || []).length ? `<details><summary>${CO.bl.length} personne${CO.bl.length > 1 ? "s" : ""} bloquée${CO.bl.length > 1 ? "s" : ""}</summary>${CO.bl.map((b) => `<div class="co-s"><p><b>${esc(b.nom)}</b></p><button type="button" class="btn ghost" data-coun="${esc(b.id)}">Débloquer</button></div>`).join("")}</details>` : ""}</section>`;
}
function coList() {
  if (CO.old) return coOld();
  if (!CO.L) return `<div class="co-g">${"<div class='card co-c co-sk' aria-hidden='true'></div>".repeat(4)}</div><p class="sr-only" role="status">Chargement</p>`;
  const ms = [...new Set(CO.L.map((x) => x.m).filter(Boolean))], F = CO.L.filter((x) => (!CO.k || x.k === CO.k) && (!CO.m || x.m === CO.m));
  const b = (k, v, l, on) => `<button type="button" data-${k}="${esc(v)}" class="${on ? "on" : ""}" aria-pressed="${on}">${l}</button>`;
  return `${CO.err ? `<p class="mb-e" role="alert">${esc(CO.err)}</p>` : ""}${coMod()}
  ${CO.L.length ? `<div class="co-f"><div class="st-by" role="group" aria-label="Type">${[["", "Tout"], ["a", "Analyses"], ["q", "Questions"]].map(([v, l]) => b("cok2", v, l, CO.k === v)).join("")}</div>${ms.length > 1 ? `<div class="st-by" role="group" aria-label="Marché">${b("com", "", "Tous les marchés", !CO.m)}${ms.map((m) => b("com", m, esc(m), CO.m === m)).join("")}</div>` : ""}</div>` : ""}
  ${F.length ? `<div class="co-g">${F.map(coCard).join("")}</div>` : `<section class="card co-0">${viScene()}<div><h2>${CO.L.length ? "Rien ici pour l'instant" : "La première analyse, c'est toi"}</h2><p>${CO.L.length ? "Change de filtre, ou publie la première." : "Montre ce que tu vois sur un marché, ou pose une question."}</p><button type="button" class="btn red" data-coa="new">Publier</button></div></section>`}
  ${CO.end ? "" : `<div class="actions co-p"><button type="button" class="btn" data-coa="more" ${CO.busy ? "disabled" : ""}>Voir plus</button></div>`}`;
}
/* une fois seulement : le pseudo et les trois règles de la maison */
const coName = () => `<section class="card co-e"><h2>Choisis ton pseudo</h2><p>Les autres verront seulement ce nom. Ton adresse e-mail et ton journal restent privés.</p>
  <form class="fields" data-coq><label class="field"><span>Pseudo</span><input type="text" name="nom" maxlength="20" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc((MB.s.nom || "").normalize("NFD").replace(/[^A-Za-z0-9_]/g, "").slice(0, 20))}"><small>3 à 20 lettres ou chiffres, sans espace ni accent. Il ne se change pas ensuite.</small></label>
  <ul class="co-r"><li>${svg("analyse")}<span><b>J'explique ce que je vois.</b> Pas de signal, pas de trade à copier.</span></li><li>${svg("check")}<span><b>Je respecte tout le monde.</b> On apprend ensemble.</span></li><li>${svg("stop")}<span><b>Pas de publicité.</b> Ni lien, ni promesse de gains.</span></li></ul>
  <p class="mb-e" role="alert"></p><div class="actions"><button class="btn red" type="submit">J'accepte et je continue</button><button type="button" class="btn ghost" data-coa="back">Annuler</button></div></form></section>`;
function coEdit() {
  const f = CO.form, s = (k, v, l) => `<button type="button" data-cos="${k}" data-v="${esc(v)}" class="${f[k] === v ? "on" : ""}" aria-pressed="${f[k] === v}">${l}</button>`, main = MK.filter((m) => !m.synth && !m.ref).map((m) => m.id), syn = f.m && SYNTHS.includes(f.m);
  const mb = (m) => `<button type="button" data-cos="m" data-v="${esc(m)}" class="${f.m === m ? "on" : ""}" aria-pressed="${f.m === m}">${viBadge(m)}<b>${esc(m)}</b></button>`;
  return `<form class="card co-e fields" data-cop1>
    <div class="seg" role="group" aria-label="Type">${s("k", "a", "Une analyse")}${s("k", "q", "Une question")}</div>
    <div class="field"><span>Marché${f.k === "q" ? " (facultatif)" : ""}</span><div class="co-k">${main.map(mb).join("")}</div><details ${syn ? "open" : ""}><summary>Synthétiques</summary><div class="co-k">${SYNTHS.map(mb).join("")}</div></details></div>
    ${f.k === "a" ? `<div class="field"><span>Ce que je vois</span><div class="seg wrap" role="group">${s("d", "Achat", "Plutôt achat")}${s("d", "Vente", "Plutôt vente")}${s("d", "", "J'attends")}</div></div>` : ""}
    <label class="field"><span>${f.k === "q" ? "Ma question" : "Titre"}</span><input type="text" data-coi="t" maxlength="90" value="${esc(f.t)}" placeholder="${f.k === "q" ? "Ex. Comment savoir si ma FVG est cassée ?" : "Ex. L'or revient dans sa FVG H4"}"></label>
    <label class="field"><span>${f.k === "q" ? "Les détails" : "Mon explication"}</span><textarea rows="6" data-coi="x" maxlength="2000" placeholder="${f.k === "q" ? "Ce que tu as essayé, ce qui te bloque." : "Le Daily, ma zone, la liquidité, ce que j'attends."}">${esc(f.x)}</textarea></label>
    <div class="field"><span>Capture (facultatif)</span>${f.img ? `<div class="co-i on" style="background-image:url('${f.img}')"></div>` : ""}<div class="actions"><label class="btn">${f.img ? "Changer l'image" : "Ajouter une image"}<input type="file" accept="image/*" data-cof hidden></label>${f.img ? `<button type="button" class="btn ghost" data-coa="img0">Retirer</button>` : ""}</div><small>Vérifie qu'on ne voit pas ton nom, ton solde ni ton numéro de compte.</small></div>
    <p class="mb-e" role="alert"></p><div class="actions"><button class="btn red" type="submit">Publier</button><span class="note">Visible par les membres acceptés.</span></div></form>`;
}
const coActs = (x, c) => `<span class="co-a">${x.u === MB.s.uid || mbChef() ? `<button type="button" data-cod="${esc(x.id)}" data-c="${c}">Supprimer</button>` : ""}${x.u !== MB.s.uid && !mbChef() ? `<button type="button" data-cow="${esc(x.id)}" data-c="${c}">Signaler</button>` : ""}${mbChef() && x.u !== MB.s.uid && !x.r ? `<button type="button" data-cob="${esc(x.u)}" data-n="${esc(x.n)}">Bloquer</button>` : ""}</span>`;
const coRepHtml = () => !CO.R ? `<p class="note">Je charge les commentaires…</p>` : CO.R.length ? CO.R.map((r) => `<li>${coWho(r, 1)}<p>${esc(r.x)}</p>${coActs(r, "salonrep")}</li>`).join("") : `<li class="co-v">Aucun commentaire. Lance la discussion.</li>`;
function coReps() { const u = document.getElementById("coR"), h = document.getElementById("coH"); if (u) u.innerHTML = coRepHtml(); if (h && CO.R) h.textContent = CO.R.length ? `${CO.R.length} commentaire${CO.R.length > 1 ? "s" : ""}` : "Commentaires"; }
function coOne() {
  const x = CO.x; if (!x) return `<section class="card empty"><p>${CO.id && CO.err ? esc(CO.err) : "Je charge…"}</p></section>`;
  return `<div class="co-2"><article class="card co-b">${coWho(x, 1)}${coTag(x)}<h2>${esc(x.t)}</h2><p class="co-tx">${esc(x.x)}</p>${x.g ? `<button type="button" class="co-i" data-cop="${esc(x.id)}" data-coz="${esc(x.id)}" aria-label="Agrandir l'image"></button>` : ""}${x.k === "a" ? `<p class="note">Une lecture personnelle, pas un signal. Je suis mon plan.</p>` : ""}${coActs(x, "salon")}</article>
    <section class="card co-d"><h2 id="coH">Commentaires</h2><ul id="coR">${coRepHtml()}</ul>
    <form data-cor><label class="sr-only" for="coT">Mon commentaire</label><textarea id="coT" rows="2" maxlength="1000" placeholder="Ce que j'en pense, ou ma question">${esc(CO.txt)}</textarea><button class="btn red" type="submit">Envoyer</button><p class="mb-e" role="alert"></p></form></section></div>`;
}
function coPage() {
  const h = (r = "") => `${pageHead("Études", "Communauté", "On partage ce qu'on voit. Chacun suit son plan.", r)}${acTabs()}`;
  if (!coIn()) return h() + (mbIs() ? `<section class="card co-l"><h2>La Communauté s'ouvre avec l'Académie</h2><p>Quand ta demande est acceptée, tu peux lire, publier et poser tes questions.</p></section>${mbLock()}` : mbBox() || `<section class="card empty"><p>Connecte-toi pour ouvrir la Communauté.</p></section>`);
  const back = `<div class="et-top"><button type="button" class="btn ghost" data-coa="back">← Communauté</button></div>`;
  if (CO.ask) return back + coName();
  if (CO.form) return back + coEdit();
  if (CO.id) return back + coOne();
  return h(CO.old ? "" : `<div class="actions"><button type="button" class="btn ghost" data-coa="load" ${CO.busy ? "disabled" : ""}>Actualiser</button><button type="button" class="btn red" data-coa="new">Publier</button></div>`) + coList();
}

/* ── gestes ── */
function coAsk(t, L) {
  return new Promise((res) => {
    const d = document.createElement("dialog"); d.className = "et-z et-hp co-q"; d.innerHTML = `<h2>${esc(t)}</h2><div class="co-ql">${L.map((x) => `<button type="button" class="btn">${esc(x)}</button>`).join("")}</div><button type="button" class="btn ghost" data-x>Annuler</button>`;
    let r = ""; d.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; if (!("x" in b.dataset)) r = b.textContent; d.close(); }); d.addEventListener("close", () => { d.remove(); res(r); }); document.body.append(d); d.showModal();
  });
}
async function coShrink(file) { for (const [w, q] of [[1400, 0.8], [1200, 0.7], [1000, 0.6], [800, 0.5]]) { const s = await fileToImage(file, w, q); if (s.length <= CO_IMG) return s; } throw new Error("Image trop lourde"); }
/* une publication part avec son image et tous ses commentaires */
async function coDel(c, id) {
  if (c === "salon") { for (const r of await coQ("salonrep", { where: coW("p", "EQUAL", { stringValue: id }), limit: 300 })) await mbDel("salonrep", r.id); await mbDel("salonimg", id); delete CO.img[id]; }
  await mbDel(c, id);
  if (mbChef()) for (const s of (CO.sig || []).filter((q) => q.i === id || q.p === id)) await mbDel("signale", s.id);
  if (CO.sig) CO.sig = CO.sig.filter((q) => q.i !== id && q.p !== id);
}
/* tout ce que j'ai publié, quand je supprime mon compte */
async function coErase() {
  const w = { where: coW("u", "EQUAL", { stringValue: MB.s.uid }), limit: 200 };
  for (const c of ["salonrep", "salon"]) for (let L; (L = await coQ(c, w)).length; ) for (const x of L) await coDel(c, x.id);
  const p = await mbGet("profils", MB.s.uid); if (p) await coCommit([{ delete: mbName("profils", MB.s.uid) }, { delete: mbName("pseudos", mbRead(p).nom.toLowerCase()) }]);
}
async function coOpen(id) {
  CO.id = id; CO.R = null; CO.err = CO.txt = ""; CO.x = (CO.L || []).find((x) => x.id === id) || null; render(); window.scrollTo(0, 0);
  if (!CO.x) { try { const d = await mbGet("salon", id); if (CO.id !== id) return; if (d) CO.x = coDoc(d); else CO.err = "Cette publication n'existe plus."; } catch (e) { CO.err = e.message + "."; } coDraw(); }
  if (CO.x) coRep(id);
}
function coBind(box) {
  const top = () => { render(); window.scrollTo(0, 0); }; mbBind(box.querySelector("#mb")); if (!coIn()) return;
  coPics(box); if (!CO.form && !CO.id && !CO.ask && !CO.busy && !CO.old && (!CO.L || Date.now() - CO.at > 5 * 60000)) coLoad();
  const need = async () => { try { if (await coMe()) return true; } catch (e) { toast(e.message + "."); return false; } CO.ask = true; top(); return false; };
  const A = {
    new: async () => { CO.form = CO.form || coF(); if (await need()) top(); }, more: () => coLoad(true), load: () => { CO.old = false; coLoad(); coDraw(); },
    rules: () => mbCopy(MB_RULES.replace("MON_UID", MB.s.uid), "Règles copiées."), img0: () => { CO.form.img = ""; etRefresh(); },
    back: () => { const f = CO.form; if (f && !CO.ask && (f.t.trim() || f.x.trim() || f.img) && !confirm("Quitter sans publier ? Ton texte sera perdu.")) return; CO.form = null; CO.ask = false; if (!f) { CO.id = CO.x = CO.R = null; } top(); },
  };
  box.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button"); if (!b || b.disabled) return; const d = b.dataset;
    try {
      if (d.coa) await A[d.coa]();
      else if (d.coo) await coOpen(d.coo);
      else if ("cok2" in d) { CO.k = d.cok2; etRefresh(); }
      else if ("com" in d) { CO.m = d.com; etRefresh(); }
      else if (d.cos) { CO.form[d.cos] = d.cos === "m" && CO.form.m === d.v ? "" : d.v; etRefresh(); const q = document.querySelector(`[data-cos="${d.cos}"][data-v="${CSS.escape(d.v)}"]`); if (q) q.focus({ preventScroll: true }); }
      else if (d.coz) { const s = await coPic(d.coz); if (s) etZoom(s); }
      else if (d.cod) {
        const post = d.c === "salon"; if (!confirm(post ? "Supprimer cette publication et ses commentaires ? Ce n'est pas réversible." : "Supprimer ce commentaire ? Ce n'est pas réversible.")) return;
        b.disabled = true; await coDel(d.c, d.cod); toast("Supprimé."); if (post) { CO.L = (CO.L || []).filter((x) => x.id !== d.cod); CO.id = CO.x = CO.R = null; top(); } else coRep(CO.id);
      }
      else if (d.cow) {
        const w = await coAsk("Qu'est-ce qui ne va pas ?", CO_WHY); if (!w) return;
        await coCommit([coAdd(["signale", `${d.cow}_${MB.s.uid}`], { c: d.c, i: d.cow, p: CO.id, w, u: MB.s.uid })]).catch((e) => { if (e.code !== 403 && e.code !== 409) throw e; }); b.disabled = true; b.textContent = "Signalé"; toast("Merci. La personne responsable va regarder.");
      }
      else if (d.cok) { b.disabled = true; for (const s of CO.sig.filter((q) => q.i === d.cok)) await mbDel("signale", s.id); CO.sig = CO.sig.filter((q) => q.i !== d.cok); etRefresh(); }
      else if (d.cob) { if (!confirm(`Bloquer ${d.n} ? Cette personne pourra lire, mais plus publier ni commenter. Tu peux la débloquer quand tu veux.`)) return; await mbPut(["bloques", d.cob], { nom: d.n }, true); CO.bl = [...(CO.bl || []).filter((x) => x.id !== d.cob), { id: d.cob, nom: d.n }]; toast(`${d.n} ne peut plus publier.`); }
      else if (d.coun) { await mbDel("bloques", d.coun); CO.bl = CO.bl.filter((x) => x.id !== d.coun); etRefresh(); }
    } catch (e) { b.disabled = false; toast(e.message + "."); }
  });
  box.addEventListener("input", (ev) => { const k = ev.target.dataset.coi; if (k && CO.form) CO.form[k] = ev.target.value; });
  box.addEventListener("change", async (ev) => { if (!("cof" in ev.target.dataset) || !ev.target.files[0]) return; try { const s = await coShrink(ev.target.files[0]); if (CO.form) { CO.form.img = s; etRefresh(); } } catch (e) { toast("Image non ajoutée. Choisis une photo JPG ou PNG."); } });
  box.addEventListener("submit", async (ev) => {
    const f = ev.target, d = f.dataset; if (!("coq" in d || "cop1" in d || "cor" in d)) return; ev.preventDefault();
    const er = f.querySelector(".mb-e"), bt = f.querySelector('[type="submit"]'), bad = (m) => { er.textContent = m; bt.disabled = false; }; if (bt.disabled) return; er.textContent = ""; bt.disabled = true;
    try {
      if ("coq" in d) {
        const nom = f.nom.value.trim(), low = nom.toLowerCase(); if (!CO_NOM.test(nom)) return bad("Écris 3 à 20 lettres ou chiffres, sans espace ni accent.");
        if (!mbChef() && /juv|admin|moder|respons/.test(low)) return bad("Ce nom est réservé. Choisis-en un autre.");
        if (await mbGet("pseudos", low)) return bad("Ce pseudo est déjà pris.");
        await coCommit([coAdd(["pseudos", low], { u: MB.s.uid }, false), coAdd(["profils", MB.s.uid], { nom, l: "" })]); CO.me = { nom, l: "" }; CO.ask = false; toast(`Bienvenue, ${nom}.`); top();
      } else if ("cop1" in d) {
        const p = CO.form, t = p.t.trim(), x = p.x.trim(); if (p.k === "a" && !p.m) return bad("Choisis le marché."); if (t.length < 5) return bad(p.k === "q" ? "Écris ta question." : "Écris un titre."); if (x.length < 10) return bad("Explique en une phrase ou deux.");
        const id = uid(); await coCommit([coAdd(["salon", id], { ...coSign(), k: p.k, m: p.m, d: p.k === "a" ? p.d : "", t, x, g: p.img ? 1 : 0 }), coMine(id), ...(p.img ? [coAdd(["salonimg", id], { u: MB.s.uid, v: p.img }, false)] : [])]);
        CO.form = null; CO.k = CO.m = ""; toast("Publié."); await coLoad(); top();
      } else {
        const a = f.querySelector("textarea"), x = a.value.trim(), p = CO.id; if (x.length < 2) return bad("Écris ton commentaire."); if (!(await coMe())) { CO.txt = x; CO.ask = true; top(); return; }
        const id = uid(); await coCommit([coAdd(["salonrep", id], { ...coSign(), p, x }), coMine(id)]); a.value = CO.txt = ""; bt.disabled = false; await coRep(p);
      }
    } catch (e) { bad(await coNo(e)); }
  });
}
