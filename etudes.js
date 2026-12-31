/* Page Études : backtests filmés, exercices, recherches et améliorations.
   Ces résultats restent à part : ils ne se mélangent jamais aux vrais trades du journal ni à la page Stats. */
"use strict";

const ET_CATS = [["Backtest", "Backtests"], ["Exercice", "Exercices"], ["Recherche", "Recherches"], ["Amélioration", "Améliorations"]];
const ET_STAT = ["À tester", "En test", "Adoptée", "Rejetée"];
const ET_R = () => [...[...new Set([PLAN.max, PLAN.tp])].map((x) => [`+${rT(x)}`, x]), ["BE", 0], ["−1R", -1]];
const ET_MIN = 30;
/* idées toujours liées à la stratégie 3.0 : catégorie, titre, consigne, objectif */
const ET_IDEES = [
  ["i1", "Backtest", "30 trades sur l'or", "Avance bougie par bougie avec le replay de TradingView, dans mes sessions. Je note tous les trades, même les perdants.", 30],
  ["i2", "Exercice", "Clôture ou mèche ?", "Je trouve 20 cassures en M30 ou M15. Avant d'avancer, je dis si ça compte : seule la clôture au-delà compte.", 20],
  ["i3", "Recherche", "M30 ou M15 pour la cassure ?", "Je note l'unité de cassure de chaque trade, puis je compare les deux dans mes résultats.", 40],
  ["i4", "Exercice", "Premium ou discount ?", "Je trace le Fibonacci sur 20 FVG H4. Baissière en premium ou haussière en discount : valable. Sinon, je passe.", 20],
  ["i5", "Backtest", "30 trades sur BTC", "Même méthode que sur l'or, pour voir si ma stratégie tient aussi sur BTC.", 30],
  ["i6", "Recherche", "IFVG ou breaker ?", "Je note la confirmation de chaque trade, puis je regarde laquelle rapporte le plus.", 40],
  ["i7", "Exercice", "IFVG, breaker ou rien ?", "Sur 20 prises de liquidité, je trace la FVG contraire. S'il n'y en a pas, je trace le breaker.", 20],
  ["i8", "Recherche", "Londres ou New York ?", "Je rejoue les mêmes jours dans mes trois sessions, puis je compare.", 40],
  ["i9", "Exercice", "Mon stop au bon endroit", "Sur 20 entrées, je place le stop derrière le dernier swing, puis je vérifie s'il a tenu.", 20],
  ["i10", "Backtest", "30 trades sur le NASDAQ", "Même méthode, pendant New York.", 30],
];
const ET = { id: null, cat: "Tout", by: "Marché", all: false, more: false, voix: true, imp: null, vu: new Set(), tl: false, f: { m: "XAUUSD", sens: "Vente", ses: "Londres", conf: "IFVG", ltf: "M15", ok: true, d: "" } };

const getEtudes = () => DB.get("etudes", []);
const etGet = (id) => getEtudes().find((e) => e.id === id) || null;
function etPut(e) { e._t = Date.now(); return DB.set("etudes", [...getEtudes().filter((x) => x.id !== e.id), e]); }
function etUpd(id, fn) { const e = etGet(id); if (!e) return null; fn(e); etPut(e); return e; }
const etNew = (o = {}) => Object.assign({ id: uid(), at: Date.now(), date: isoToday(), cat: "Backtest", titre: "", marche: "", note: "", but: 0, statut: "À tester", vids: [], imgs: [], marks: [], tests: [], ok: 0, ko: 0 }, o);
const etName = (e) => e.titre || `${e.cat} du ${dateFr(e.date)}`;
const etPl = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
const etTr = (L) => L.flatMap((e) => (e.tests || []).map((t) => ({ ...t, marche: t.m, respect: t.ok })));
const etR0 = (r) => (r ? fmtR(r) : "0R");
/* ne pas redessiner la page pendant qu'une vidéo joue ou qu'un fichier arrive */
const etBusy = () => location.hash === "#etudes" && (!!ET.imp || [...document.querySelectorAll("#et video")].some((v) => !v.paused));
function etRefresh() { if (location.hash !== "#etudes") return; const y = window.scrollY; render(); window.scrollTo(0, y); }

/* ── lien avec l'enregistreur ── */
function etRecBegin(r) {
  let e = r.etId && etGet(r.etId);
  if (!e) { e = etNew(); r.etId = e.id; }
  e.vids.push({ id: r.id, ext: r.ext, dur: 0, size: 0, at: Date.now() }); etPut(e);
  ET.id = e.id; if (location.hash === "#etudes") render();
}
function etRecMark(r, t) { etUpd(r.etId, (e) => e.marks.push({ id: uid(), v: r.id, t, x: "" })); if (ET.id === r.etId) etPaint("k"); }
const etVidIn = (r, o) => etUpd(r.etId, (x) => { const v = x.vids.find((q) => q.id === r.id) || (x.vids.push({ id: r.id, ext: r.ext, at: Date.now() }), x.vids[x.vids.length - 1]); Object.assign(v, o); });
async function etRecDone(r, f) {
  etVidIn(r, { dur: r.dur, size: f.size }); // tout de suite : la durée exacte et l'image demandent encore plusieurs secondes
  const m = await vidMeta(URL.createObjectURL(f.blob)), img = m.img ? uid() : null;
  if (img) await IMG.put(img, m.img).catch(() => {});
  let e = etGet(r.etId);
  if (!e) { e = etNew({ id: r.etId }); etPut(e); } // l'étude a disparu entre-temps : la vidéo ne se perd pas
  etVidIn(r, { dur: m.dur || r.dur, size: f.size, img });
  toast(`Vidéo rangée : ${vTime(r.dur)}, ${vSize(f.size)}.`, 4000);
}
/* une vidéo entière dans le dossier, mais dont la fiche n'a ni taille ni durée (page fermée avant la fin du rangement) : je complète la fiche */
async function etRepair() {
  if (!SERVED || VX.rec || ET.fix || ET.imp || document.hidden) return; // une page cachée lit mal les vidéos
  const L = getEtudes().flatMap((e) => (e.vids || []).filter((v) => (!v.size || !v.dur) && !ET.vu.has(v.id)).map((v) => [e.id, v.id])); if (!L.length) return;
  ET.fix = true; let n = 0;
  try {
    const a = await vidList(); if (!a || !L.some(([, id]) => a[id])) return;
    await new Promise((s) => setTimeout(s, 9000)); // un fichier qui grossit encore est un enregistrement en cours ailleurs
    const b = await vidList(); if (!b || VX.rec) return;
    for (const [et, id] of L) {
      if (!b[id] || a[id] !== b[id]) continue;
      ET.vu.add(id); // un seul essai par ouverture de l'application
      const m = await vidMeta(`/api/video/${id}`, 60000); if (VX.rec) return;
      const img = m.img ? uid() : null; if (img) await IMG.put(img, m.img).catch(() => {});
      etUpd(et, (e) => { const v = e.vids.find((q) => q.id === id); if (v && (!v.size || (!v.dur && m.dur))) { Object.assign(v, { size: b[id], dur: m.dur || v.dur || 0, img: img || v.img || null }); n++; } });
    }
  } finally { ET.fix = false; }
  if (n && !etBusy() && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) etRefresh();
}
async function etImport(file, etId) {
  if (ET.imp) return;
  if (!/^video\//.test(file.type) && !/\.(webm|mp4|mov|m4v|mkv)$/i.test(file.name)) { toast("Choisis un fichier vidéo."); return; }
  const id = uid(); ET.imp = { p: 0 };
  const show = (p) => { ET.imp.p = p; document.querySelectorAll("[data-imp]").forEach((b) => { b.hidden = false; b.textContent = `Ajout de la vidéo : ${Math.round(p * 100)} %`; }); };
  show(0);
  try {
    const f = await vidImport(id, file, show), m = await vidMeta(URL.createObjectURL(file)), img = m.img ? uid() : null;
    if (img) await IMG.put(img, m.img).catch(() => {});
    const e = (etId && etGet(etId)) || etNew({ titre: file.name.replace(/\.\w+$/, "").slice(0, 80) });
    e.vids.push({ id, ext: f.ext, dur: m.dur, size: f.size, img, at: Date.now() }); etPut(e); ET.id = e.id;
    toast(m.bad ? "Vidéo ajoutée, mais ce navigateur ne sait pas la lire. Le format MP4 marche partout." : "Vidéo ajoutée.", m.bad ? 6000 : 2600);
  } catch (e) { await vidDel(id); toast("Vidéo non ajoutée : " + (e.name === "QuotaExceededError" ? "plus assez de place dans ce navigateur" : e.message || "stockage bloqué") + ".", 6000); }
  ET.imp = null; etRefresh();
}

/* ── liste ── */
function etCard(e) {
  const cv = e.vids.find((x) => x.cov), v = cv || e.vids.find((x) => x.img), im = cv ? cv.cov : v ? v.img : e.imgs[0], s = summarize(etTr([e])), d = e.vids.reduce((a, x) => a + (x.dur || 0), 0), n = e.ok + e.ko;
  const res = s.n ? `${etPl(s.n, "trade")} · ${etR0(s.totR)}` : n ? `${e.ok} sur ${n} réussis` : e.cat === "Amélioration" ? e.statut : e.note ? "Notes" : "À remplir";
  return `<button type="button" class="card et-c" data-open="${esc(e.id)}"><span class="et-i" ${im ? `data-thumb="${esc(im)}"` : ""}>${e.vids.length ? `${cv ? "" : svg("play")}<em>${d ? vTime(d) : "vidéo"}</em>` : im ? "" : `<i>${svg({ Backtest: "stats", Exercice: "check", Recherche: "analyse" }[e.cat] || "strat")}</i>`}</span>
    <span class="et-x"><small>${esc(e.cat)}${e.marche ? " · " + esc(e.marche) : ""}</small><b>${esc(etName(e))}</b><span>${dateFr(e.date)} · ${esc(res)}</span></span></button>`;
}
function etIdees() {
  const done = new Set(getEtudes().map((e) => e.idee)), mot = {};
  getTrades().filter((t) => !t.respect).forEach((t) => (t.manque || []).forEach((m) => (mot[m] = (mot[m] || 0) + 1)));
  const w = Object.entries(mot).sort((a, b) => b[1] - a[1])[0];
  return [...(w ? [["m:" + w[0], "Amélioration", `Corriger : ${w[0]}`, `C'est l'erreur qui revient le plus dans mon journal (${w[1]} fois). Je revois ces trades, j'écris une règle simple et je la teste.`, 0]] : []), ...ET_IDEES].filter((i) => !done.has(i[0]));
}
function etGroups(tr) {
  return [["Marché", MARKETS.map((m) => [m, (t) => t.m === m])], ["Session", SESSIONS.map((s) => [s.id, (t) => t.ses === s.id])], ["Sens", [["Achat", (t) => t.sens === "Achat"], ["Vente", (t) => t.sens === "Vente"]]],
    ["Confirmation", CONFS.map((c) => [c, (t) => t.conf === c])], ["Cassure", ["M30", "M15"].map((u) => [u, (t) => t.ltf === u])], ["Plan", [["Dans mon plan", (t) => t.ok], ["Hors plan", (t) => !t.ok]]]]
    .map(([n, r]) => [n, r.map(([k, f]) => [k, summarize(tr.filter(f))])]);
}
function etList() {
  const L = getEtudes().sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at), tr = etTr(L), s = summarize(tr), wk = mondayOf(isoToday()), F = L.filter((e) => ET.cat === "Tout" || e.cat === ET.cat), show = ET.all ? F : F.slice(0, 12), I2 = etIdees(), ids = ET.more ? I2 : I2.slice(0, 3);
  const G = etGroups(tr), cur = G.find((g) => g[0] === ET.by) || G[0], dur = L.flatMap((e) => e.vids).reduce((a, v) => a + (v.dur || 0), 0), can = recCan();
  return `${pageHead("Études", "Mon labo", "Je m'entraîne, je mesure, je m'améliore.", `<button class="btn" data-a="new">Nouvelle étude</button>`)}${acTabs()}
  ${tnCard()}
  <section class="card et-h"><div><h2>${can ? "Filmer mon écran" : "Ajouter une vidéo"}</h2><p>${can ? "Je fais mon backtest en parlant. La vidéo se range ici toute seule." : "Ajoute une vidéo de backtest ou d'exercice. Pour filmer ton écran, ouvre l'application sur ton ordinateur avec Chrome ou Edge."}</p>
      <div class="actions">${can ? `<button class="btn red" data-a="rec" ${VX.rec ? "disabled" : ""}>${VX.rec ? "Enregistrement en cours" : "Enregistrer mon écran"}</button>` : ""}<label class="btn">Ajouter une vidéo<input type="file" accept="video/*,.mkv" data-vfile hidden></label></div>
      ${can ? `<label class="et-v"><input type="checkbox" data-voix ${ET.voix ? "checked" : ""}> Enregistrer aussi ma voix</label>` : ""}<p class="note" data-imp hidden></p></div>
    <dl class="et-k3"><div><dt>Cette semaine</dt><dd>${etPl(L.filter((e) => e.date >= wk).length, "étude")}</dd></div><div><dt>Trades de backtest</dt><dd>${tr.length}</dd></div><div><dt>Vidéos</dt><dd>${dur ? vTime(dur) : "0:00"}</dd></div></dl></section>
  ${ids.length ? `<section class="et-s"><div class="sec-head"><h2>À travailler</h2>${I2.length > 3 ? `<button class="btn ghost" data-a="more">${ET.more ? "Voir moins" : "Autres idées"}</button>` : ""}</div>
    <div class="et-g">${ids.map((i) => `<article class="card et-d"><span class="et-a">${svg({ Backtest: "stats", Exercice: "check", Recherche: "analyse", Amélioration: "strat" }[i[1]] || "strat")}</span>${i[4] ? `<span class="et-o"><b>${i[4]}</b>à faire</span>` : ""}<small>${esc(i[1])}</small><h3>${esc(i[2])}</h3><p>${esc(i[3].split(". ")[0].replace(/\.$/, ""))}.</p><button class="btn" data-idee="${esc(i[0])}">Commencer</button></article>`).join("")}</div></section>` : ""}
  <section class="et-s"><div class="sec-head"><h2>Mes études</h2></div>
    ${L.length ? `<div class="st-by" role="group" aria-label="Catégorie">${[["Tout", "Tout"], ...ET_CATS].map(([k, n]) => `<button type="button" data-cat="${k}" class="${ET.cat === k ? "on" : ""}" aria-pressed="${ET.cat === k}">${n} · ${k === "Tout" ? L.length : L.filter((e) => e.cat === k).length}</button>`).join("")}</div>
    ${show.length ? `<div class="et-g">${show.map(etCard).join("")}</div>` : `<p class="note">Rien dans cette catégorie pour l'instant.</p>`}${F.length > show.length ? `<div class="actions"><button class="btn ghost" data-a="all">Voir les ${F.length}</button></div>` : ""}`
    : `<div class="card et-0">${svg("etudes")}<div><b>Ma première étude</b><p>Choisis une idée ci-dessus, ou enregistre ton écran.</p></div></div>`}</section>
  ${s.n ? `<section class="card st-w et-r"><div class="sec-head"><h2>Résultats de mes backtests</h2><span class="chip">à part de mes vrais trades</span></div>
    <div class="et-n"><div><strong>${etR0(s.totR)}</strong><span>${etPl(s.n, "trade")}</span></div><div><strong>${Math.round(s.wr * 100)} %</strong><span>gagnants</span></div><div><strong>${etR0(s.avgR)}</strong><span>par trade</span></div></div>
    ${s.n < ET_MIN ? `<p class="note">${s.n} trade${s.n > 1 ? "s" : ""} sur ${ET_MIN} : trop tôt pour conclure.</p>` : ""}
    <div class="st-by" role="group" aria-label="Comparer par">${G.map(([n]) => `<button type="button" data-by="${esc(n)}" class="${n === cur[0] ? "on" : ""}" aria-pressed="${n === cur[0]}">${esc(n)}</button>`).join("")}</div>${barRows(cur[1])}
    ${s.n >= ET_MIN ? `<p class="note">Compare seulement des groupes d'au moins ${ET_MIN} trades. Un backtest se fait au calme : en réel, l'émotion et les frais changent le résultat.</p>` : ""}</section>` : ""}`;
}

/* ── une étude ── */
const etSeg = (k, L, v) => `<div class="seg wrap" role="group">${L.map((x) => { const [val, n] = Array.isArray(x) ? x : [x, x]; return `<button type="button" data-set="${k}" data-v="${esc(val)}" class="${v === val ? "on" : ""}" aria-pressed="${v === val}">${esc(n)}</button>`; }).join("")}</div>`;
const etGoal = (n, but) => (but ? `<div class="et-b"><div class="st-mb"><i style="width:${Math.min(100, (n / but) * 100)}%"></i></div><span>${n} sur ${but}</span></div>` : "");
const ET_PART = {
  /* moments marqués */
  k(e) {
    const L = e.marks.slice().sort((a, b) => e.vids.findIndex((v) => v.id === a.v) - e.vids.findIndex((v) => v.id === b.v) || a.t - b.t);
    return `<div class="sec-head"><h3>Moments à revoir</h3>${e.vids.length ? `<button class="btn" data-a="mark">Marquer ce moment</button>` : ""}</div>
    ${L.length ? `<ul class="et-k">${L.map((m) => `<li><button type="button" data-go="${esc(m.id)}">${vTime(m.t)}</button><input type="text" data-mx="${esc(m.id)}" maxlength="200" value="${esc(m.x)}" placeholder="Ce que je vois ici" aria-label="Note à ${vTime(m.t)}"><button type="button" class="icon-btn" data-mdel="${esc(m.id)}" aria-label="Retirer ce moment">✕</button></li>`).join("")}</ul>` : `<p class="note">Mets la vidéo sur pause au bon endroit, puis marque-le. Tu y reviendras d'un clic.</p>`}`;
  },
  /* trades de backtest, ou score d'exercice */
  t(e) {
    if (e.cat === "Exercice") {
      const n = e.ok + e.ko;
      return `<h2>Mon score</h2>${etGoal(n, e.but)}<div class="et-n"><div><strong>${n ? Math.round((e.ok / n) * 100) + " %" : "–"}</strong><span>réussite</span></div><div><strong>${e.ok}</strong><span>réussis</span></div><div><strong>${e.ko}</strong><span>ratés</span></div></div>
        <div class="et-q"><button class="btn g" data-sc="ok">Réussi</button><button class="btn l" data-sc="ko">Raté</button></div>${n ? `<button class="btn ghost" data-a="undo">Annuler le dernier</button>` : ""}`;
    }
    const f = ET.f, s = summarize(etTr([e])), L = e.tests.slice().reverse();
    return `<h2>Mes trades testés</h2>${etGoal(s.n, e.but)}
      ${s.n ? `<div class="et-n"><div><strong>${etR0(s.totR)}</strong><span>${etPl(s.n, "trade")}</span></div><div><strong>${Math.round(s.wr * 100)} %</strong><span>gagnants</span></div><div><strong>${etR0(s.avgR)}</strong><span>par trade</span></div></div>` : `<p class="note">Choisis le contexte, puis touche le résultat : le trade est noté.</p>`}
      <div class="fields et-f"><div class="field"><span>Marché</span><select data-tf="m">${MARKETS.map((m) => `<option ${f.m === m ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></div>
        <div class="field"><span>Sens</span>${etSeg("f.sens", ["Vente", "Achat"], f.sens)}</div><div class="field"><span>Session</span>${etSeg("f.ses", SESSIONS.map((x) => x.id), f.ses)}</div>
        <div class="field"><span>Confirmation</span>${etSeg("f.conf", CONFS, f.conf)}</div><div class="field"><span>Clôture en</span>${etSeg("f.ltf", ["M30", "M15"], f.ltf)}</div>
        <div class="field"><span>Plan respecté</span>${etSeg("f.ok", [["1", "Oui"], ["0", "Non"]], f.ok ? "1" : "0")}</div><label class="field"><span>Date sur le graphique (facultatif)</span><input type="date" data-tf="d" value="${esc(f.d)}"></label></div>
      <div class="et-q" role="group" aria-label="Noter le résultat">${ET_R().map(([n, r]) => `<button class="btn ${r > 0 ? "g" : r < 0 ? "l" : ""}" data-r="${r}">${n}</button>`).join("")}</div>
      ${L.length ? `<details data-tl ${ET.tl ? "open" : ""}><summary>Voir ${L.length > 1 ? `les ${L.length} trades` : "le trade"}</summary><ul class="et-t">${L.map((t) => `<li><b>${t.r ? fmtR(t.r) : "BE"}</b><span>${esc(t.m)} · ${esc(t.sens)} · ${esc(t.ses)} · ${esc(t.conf)} ${esc(t.ltf)}${t.d ? " · " + dateFr(t.d) : ""}${t.ok ? "" : " · hors plan"}</span><button type="button" class="icon-btn" data-tdel="${esc(t.id)}" aria-label="Retirer ce trade">✕</button></li>`).join("")}</ul></details>` : ""}`;
  },
};
function etPaint(p) { const b = document.getElementById("et-" + p), e = etGet(ET.id); if (b && e) b.innerHTML = ET_PART[p](e); }
function etOne(e) {
  const rec = VX.rec && VX.rec.etId === e.id, can = recCan() && !VX.rec;
  return `<div class="et-top"><button class="btn ghost" data-a="back">← Mes études</button><button class="btn ghost danger" data-a="del" ${rec ? "disabled" : ""}>Supprimer</button></div>
  <div class="et-w"><div class="et-l">
    <section class="card"><input type="text" class="et-ti" data-e="titre" maxlength="100" value="${esc(e.titre)}" placeholder="${esc(etName(e))}" aria-label="Titre de l'étude">
      ${etSeg("cat", ET_CATS.map((c) => c[0]), e.cat)}
      ${e.vids.map((v) => (rec && VX.rec.id === v.id ? `<div class="et-p"><p>Enregistrement en cours…</p></div>` : `<div class="et-p" data-vid="${esc(v.id)}"><p>Je cherche la vidéo…</p></div>`)).join("")}
      <div class="actions">${can ? `<button class="btn ${e.vids.length ? "" : "red"}" data-a="rec">Enregistrer mon écran</button>` : ""}<label class="btn">Ajouter une vidéo<input type="file" accept="video/*,.mkv" data-vfile hidden></label></div><p class="note" data-imp hidden></p>
      ${e.vids.length || e.marks.length ? `<div id="et-k">${ET_PART.k(e)}</div>` : ""}</section>
    <section class="card"><div class="sec-head"><h2>Mes notes</h2><button type="button" class="btn" data-a="dict">${svg("mic", "ic")} Dicter</button></div>
      <textarea data-e="note" rows="6" placeholder="Ce que j'ai vu, ce que j'ai appris, ce que je fais la prochaine fois">${esc(e.note)}</textarea><p class="note" id="etDict"></p>
      <h3>Captures</h3><div class="et-im">${e.imgs.map((i) => `<div><button type="button" class="et-i" data-big="${esc(i)}" data-thumb="${esc(i)}" aria-label="Agrandir la capture"></button><button type="button" class="icon-btn" data-idel="${esc(i)}" aria-label="Retirer cette capture">✕</button></div>`).join("")}<label class="et-add">Ajouter<input type="file" accept="image/*" multiple data-ifile hidden></label></div></section>
  </div><div class="et-l">
    ${e.cat === "Amélioration" ? `<section class="card"><h2>Où en est cette idée ?</h2>${etSeg("statut", ET_STAT, e.statut)}<p class="note">${{ "À tester": "J'écris ma règle dans les notes, en une phrase simple.", "En test": `Je la teste sur ${ET_MIN} trades avant de décider.`, "Adoptée": "Elle marche. Je l'ajoute à ma stratégie.", "Rejetée": "Elle n'apporte rien. Je garde la trace pour ne pas recommencer." }[e.statut]}</p></section>` : ""}
    <section class="card" id="et-t">${ET_PART.t(e)}</section>
    <section class="card"><div class="fields"><label class="field"><span>Date de l'étude</span><input type="date" data-e="date" value="${esc(e.date)}"></label>
      <label class="field"><span>Marché</span><select data-e="marche"><option value="">Plusieurs, ou aucun</option>${MK.map((m) => `<option ${e.marche === m.id ? "selected" : ""}>${esc(m.id)}</option>`).join("")}</select></label>
      <label class="field"><span>Objectif (nombre)</span><input type="number" min="0" max="500" inputmode="numeric" data-e="but" value="${e.but || ""}" placeholder="ex. 30"></label></div></section>
  </div></div>`;
}
PAGES.etudes = () => { if (TN.on) return `<div id="et">${tnPage()}</div>`; const e = ET.id && etGet(ET.id); if (!e) ET.id = null; return `<div id="et">${e ? etOne(e) : AC.tab === "ac" ? acPage() : AC.tab === "co" ? coPage() : AC.tab === "mb" && mbChef() ? tbPage() : etList()}</div>`; };

/* ── vidéos de l'étude ouverte ── */
async function etPlayers(box, only) {
  if (syncOn()) vsFar(60000).then(vsShow, (e) => { VS.err = /fetch/i.test(e.message) ? "pas de connexion" : e.message; vsShow(); });
  for (const p of box.querySelectorAll(only ? `[data-vid="${CSS.escape(only)}"]` : "[data-vid]")) {
    const id = p.dataset.vid, e = etGet(ET.id), v = e && e.vids.find((x) => x.id === id), url = await vidUrl(id);
    if (!p.isConnected || !v) return;
    const inf = `<div class="et-pi"><span class="et-pt">${[v.dur && vTime(v.dur), v.size && vSize(v.size)].filter(Boolean).join(" · ")}</span>${url ? `<span data-vs="${esc(id)}" data-here="1"></span>` : ""}${url ? `<a class="lnk" href="${esc(url)}" download="${esc(etName(e).replace(/[\\/:*?"<>|]/g, " "))}.${esc(v.ext)}">Télécharger</a>` : ""}${v.cov ? `<span class="et-i et-cv" data-cv="${esc(v.cov)}" role="img" aria-label="Photo de couverture"></span>` : ""}<label class="btn">${v.cov ? "Changer la couverture" : "Mettre une photo de couverture"}<input type="file" accept="image/*" data-cfile="${esc(id)}" hidden></label>${v.cov ? `<button type="button" class="btn ghost" data-cdel="${esc(id)}">Retirer la couverture</button>` : ""}<button type="button" class="btn ghost" data-vdel="${esc(id)}">Retirer la vidéo</button></div>`;
    const cv = () => { const c = p.querySelector("[data-cv]"); if (c) showThumb(c, c.dataset.cv); };
    if (!url) { p.innerHTML = `<p>${SERVED && !VX.list ? "Vidéo introuvable ici. Relance l'application sur ton ordinateur, puis réessaie." : ""}</p>${inf}`; const w = p.querySelector("p"); if (!w.textContent) { w.dataset.vs = id; w.dataset.here = "0"; vsShow(); } cv(); continue; }
    p.innerHTML = `<video controls playsinline preload="metadata" src="${esc(url)}"></video>${inf}`; cv(); vsShow();
    const el = p.querySelector("video");
    el.addEventListener("loadedmetadata", () => vidFix(el), { once: true });
    el.addEventListener("error", () => { if (el.isConnected) el.outerHTML = `<p>Ce navigateur ne sait pas lire cette vidéo. Télécharge-la pour la regarder.</p>`; });
  }
}
function etSeek(m) {
  const v = document.querySelector(`#et [data-vid="${CSS.escape(m.v)}"] video`);
  if (!v) { toast("Ouvre d'abord la vidéo sur cet appareil."); return; }
  v.currentTime = m.t; v.play().catch(() => {}); v.scrollIntoView({ block: "center", behavior: "smooth" });
}
/* photo de couverture d'une vidéo : à la place de l'image tirée de la vidéo. L'Académie la reprend si elle cite cette vidéo. */
async function etCover(eid, vid, file) {
  let id = null, data = null;
  try { if (file) { data = await fileToImage(file, 1280, 0.85); id = uid(); await IMG.put(id, data); } } catch (e) { toast("Image non ajoutée. Choisis une photo JPG ou PNG."); return; }
  let old = null; etUpd(eid, (e) => { const v = e.vids.find((q) => q.id === vid); if (v) { old = v.cov; if (id) v.cov = id; else delete v.cov; } });
  if (old) await IMG.del(old).catch(() => {});
  for (const x of acUses(vid)) if (!x.cov || x.covE) { const c = data ? await acSmall(data) : ""; acUpd(x.id, (y) => { y.cov = c; y.covE = !!c; }); }
  toast(id ? "Couverture ajoutée." : "Couverture retirée."); etRefresh();
}
async function etDelete() {
  const e = etGet(ET.id); if (!e || !confirm(`Supprimer « ${etName(e)} »${e.vids.length ? " et sa vidéo" : ""} ?${e.vids.some((v) => acUses(v.id).length) ? " Cette vidéo est aussi dans l'Académie : elle n'y sera plus visible." : ""} Ce n'est pas réversible.`)) return;
  document.querySelectorAll("#et video").forEach((v) => { v.pause(); v.removeAttribute("src"); v.load(); });
  let ok = true; for (const v of e.vids) { ok = (await vidDel(v.id)) && ok; if (v.img) await IMG.del(v.img).catch(() => {}); if (v.cov) await IMG.del(v.cov).catch(() => {}); }
  for (const i of e.imgs) await IMG.del(i).catch(() => {});
  DB.set("etudesDel", [...DB.get("etudesDel", []), e.id].slice(-300)); DB.set("etudes", getEtudes().filter((x) => x.id !== e.id));
  ET.id = null; render(); window.scrollTo(0, 0); toast(ok ? "Étude supprimée." : "Étude supprimée, mais un fichier vidéo est resté dans donnees/etudes.", ok ? 2600 : 6000);
}

BINDS.etudes = (view) => {
  const box = view.querySelector("#et"), top = () => { render(); window.scrollTo(0, 0); }, up = (fn) => etUpd(ET.id, fn);
  tnBind(view); if (TN.on) return;
  etRepair();
  box.addEventListener("click", (ev) => { const b = ev.target.closest("[data-act]"); if (b && b.dataset.act !== AC.tab) { AC.tab = b.dataset.act; AC.id = null; top(); } });
  if (AC.tab === "ac" && !ET.id) { acBind(box); return; }
  if (AC.tab === "co" && !ET.id) { coBind(box); return; }
  if (AC.tab === "mb" && !ET.id && mbChef()) { tbBind(box); return; }
  box.querySelectorAll("[data-thumb]").forEach((el) => showThumb(el, el.dataset.thumb));
  etPlayers(box);
  if (ET.imp) box.querySelectorAll("[data-imp]").forEach((b) => { b.hidden = false; b.textContent = `Ajout de la vidéo : ${Math.round(ET.imp.p * 100)} %`; });
  const A = {
    new: () => { const e = etNew({ cat: ET.cat === "Tout" ? "Backtest" : ET.cat }); etPut(e); ET.id = e.id; top(); },
    rec: () => recStart(ET.id, ET.voix), more: () => { ET.more = !ET.more; etRefresh(); }, all: () => { ET.all = true; etRefresh(); },
    back: () => { if (REC) REC.stop(); ET.id = null; AC.tab = "me"; top(); }, del: etDelete,
    dict: (b) => toggleDict(box.querySelector('[data-e="note"]'), box.querySelector("#etDict"), b),
    undo: () => { up((e) => { if (e.last === "ko" && e.ko) e.ko--; else if (e.ok) e.ok--; else if (e.ko) e.ko--; e.last = ""; }); etPaint("t"); },
    mark: () => {
      const vs = [...box.querySelectorAll("[data-vid] video")], v = vs.find((x) => !x.paused) || vs.find((x) => x.currentTime > 0) || vs[0];
      if (!v) { toast("La vidéo n'est pas sur cet appareil."); return; }
      const id = uid(); up((e) => e.marks.push({ id, v: v.closest("[data-vid]").dataset.vid, t: Math.floor(v.currentTime), x: "" })); etPaint("k");
      const i = box.querySelector(`[data-mx="${id}"]`); if (i) i.focus();
    },
  };
  box.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button"); if (!b || b.disabled) return; const d = b.dataset;
    if (d.a) A[d.a](b);
    else if (d.open) { ET.id = d.open; top(); }
    else if (d.cat) { ET.cat = d.cat; ET.all = false; etRefresh(); }
    else if (d.by) { ET.by = d.by; etRefresh(); }
    else if (d.idee) { const i = etIdees().find((x) => x[0] === d.idee), e = etNew({ idee: i[0], cat: i[1], titre: i[2], note: i[3] + "\n\n", but: i[4] }); etPut(e); ET.id = e.id; top(); }
    else if (d.set) {
      const [k, s] = d.set.split(".");
      if (s) { ET.f[s] = s === "ok" ? d.v === "1" : d.v; etPaint("t"); const q = box.querySelector(`[data-set="${d.set}"][data-v="${CSS.escape(d.v)}"]`); if (q) q.focus({ preventScroll: true }); } else { up((e) => { e[k] = d.v; }); etRefresh(); }
    }
    else if (d.r != null) { up((e) => e.tests.push({ id: uid(), r: +d.r, ...ET.f })); etPaint("t"); const q = box.querySelector(`[data-r="${d.r}"]`); if (q) q.focus({ preventScroll: true }); }
    else if (d.tdel) { up((e) => { e.tests = e.tests.filter((t) => t.id !== d.tdel); }); etPaint("t"); }
    else if (d.sc) { up((e) => { e[d.sc]++; e.last = d.sc; }); etPaint("t"); const q = box.querySelector(`[data-sc="${d.sc}"]`); if (q) q.focus({ preventScroll: true }); }
    else if (d.go) { const m = etGet(ET.id).marks.find((x) => x.id === d.go); if (m) etSeek(m); }
    else if (d.mdel) { up((e) => { e.marks = e.marks.filter((m) => m.id !== d.mdel); }); etPaint("k"); }
    else if (d.big) { const s = await IMG.get(d.big); if (s) etZoom(s); }
    else if (d.idel) { if (!confirm("Retirer cette capture ?")) return; await IMG.del(d.idel).catch(() => {}); up((e) => { e.imgs = e.imgs.filter((i) => i !== d.idel); }); etRefresh(); }
    else if (d.cdel) { if (confirm("Retirer cette photo de couverture ?")) await etCover(ET.id, d.cdel, null); }
    else if (d.vdel) {
      if (!confirm(`Retirer cette vidéo ? ${syncOn() ? "Elle disparaît de cette étude sur tous tes appareils." : "Le fichier sera effacé."}${acUses(d.vdel).length ? " Elle est aussi dans l'Académie : elle n'y sera plus visible." : ""} Ce n'est pas réversible.`)) return;
      const v = b.closest("[data-vid]").querySelector("video"); if (v) { v.pause(); v.removeAttribute("src"); v.load(); }
      if (!(await vidDel(d.vdel))) { toast("Vidéo non effacée. Réessaie dans un instant."); etRefresh(); return; }
      const x = etGet(ET.id).vids.find((q) => q.id === d.vdel); if (x && x.img) await IMG.del(x.img).catch(() => {}); if (x && x.cov) await IMG.del(x.cov).catch(() => {});
      up((e) => { e.vids = e.vids.filter((q) => q.id !== d.vdel); e.marks = e.marks.filter((m) => m.v !== d.vdel); }); etRefresh();
    }
  });
  const save = (el) => { const d = el.dataset; if (d.e === "date" && !el.value) return; if (d.e) up((e) => { e[d.e] = d.e === "but" ? Math.max(0, Math.min(500, Math.round(+el.value || 0))) : el.value; }); else if (d.mx) up((e) => { const m = e.marks.find((x) => x.id === d.mx); if (m) m.x = el.value; }); };
  box.addEventListener("input", (ev) => { if (ev.target.matches("[data-e], [data-mx]")) save(ev.target); });
  box.addEventListener("change", async (ev) => {
    const el = ev.target, d = el.dataset;
    if ("voix" in d) ET.voix = el.checked;
    else if (d.tf) ET.f[d.tf] = el.value;
    else if (d.e === "but") etPaint("t");
    else if ("vfile" in d) { if (el.files[0]) etImport(el.files[0], ET.id); el.value = ""; }
    else if ("cfile" in d) { if (el.files[0]) await etCover(ET.id, d.cfile, el.files[0]); }
    else if ("ifile" in d) { const eid = ET.id; for (const f of [...el.files]) { try { const id = uid(); await IMG.put(id, await fileToImage(f)); etUpd(eid, (e) => e.imgs.push(id)); } catch (e) { toast("Image non ajoutée."); } } etRefresh(); }
  });
  // la dictée écrit dans la case sans prévenir : on enregistre dès que la case perd la main ou que la dictée avance
  const nt = box.querySelector('[data-e="note"]'); if (nt) { const id = ET.id; let was = nt.value; const tm = setInterval(() => { if (!nt.isConnected) { clearInterval(tm); } if (nt.value !== was) { was = nt.value; etUpd(id, (e) => { e.note = was; }); } }, 1000); }
  box.addEventListener("toggle", (ev) => { if (ev.target.matches("[data-tl]")) ET.tl = ev.target.open; }, true);
};
function etZoom(src) {
  const d = document.createElement("dialog"); d.className = "et-z"; d.innerHTML = `<img alt="Capture agrandie"><button class="btn" autofocus>Fermer</button>`; d.querySelector("img").src = src;
  d.addEventListener("click", () => d.close()); d.addEventListener("close", () => d.remove()); document.body.append(d); d.showModal();
}
