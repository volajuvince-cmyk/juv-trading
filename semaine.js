/* Module S — Préparation de la semaine : pour chaque marché la FVG H4 (sinon H1), son filtre Fibonacci, le Daily si besoin,
   puis les scénarios « si / alors ». Le DXY sert de boussole pour le forex et l'or. Aucun signal : c'est son analyse, rangée. */
"use strict";

const W = { week: null, m: null, step: "H4", plan: false, busy: false, view: "trace" };
const WTF = [["H4", "H4", "240"], ["H1", "H1", "60"], ["D", "Daily", "D"]];
/* les semaines préparées avant la stratégie 3.0 gardent leur page Weekly */
const wtfOf = (w) => (w.W ? [...WTF, ["W", "Weekly", "W"]] : WTF);
const WZ = { BISI: "FVG haussière", SIBI: "FVG baissière", Aucune: "Aucune FVG" };
const WZONES = Object.keys(WZ);
const WREACT = ["Pas encore touchée", "Réaction avec displacement", "Réaction sans displacement", "Cassée (IFVG)"];
const WPRIO = ["À trader", "En observation", "Écarté"];

/* samedi et dimanche, on prépare la semaine qui vient */
const weekDefault = () => { const t = isoToday(), wd = weekdayOf(t); return mondayOf(wd === 6 ? addDays(t, 2) : wd === 0 ? addDays(t, 1) : t); };
const weekAll = (wk) => DB.get("weeks", {})[wk] || {};
const getWeek = (wk, m) => weekAll(wk)[m] || {};
function setWeek(wk, m, v) {
  const all = DB.get("weeks", {}); all[wk] = all[wk] || {};
  all[wk][m] = Object.assign({}, v, { _t: Date.now() });
  DB.set("weeks", all);
}
const weekLabel = (wk) => { const a = addDays(wk, -1), b = addDays(wk, 5), mo = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("fr-CA", { month: "long", timeZone: "UTC" }); return `${+a.slice(8)}${mo(a) === mo(b) ? "" : " " + mo(a)} au ${+b.slice(8)} ${mo(b)}`; };
const bNum = (b) => (b === "Haussier" ? 1 : b === "Baissier" ? -1 : 0);
const bTxt = (n) => (n === 1 ? "Haussier" : n === -1 ? "Baissier" : "Neutre");
const bChip = (b) => (b === "Haussier" ? "ok" : b === "Baissier" ? "red" : "dim");
const zTxt = (z) => (z && z.zone && z.zone !== "Aucune" ? `${WZ[z.zone] || z.zone}${z.bot && z.top ? ` ${z.bot}–${z.top}` : z.bot || z.top ? ` ${z.bot || z.top}` : ""}` : "");
const tfDone = (z) => !!(z && (z.biais || z.note || z.zone));
const weekPrepared = (w) => ["H4", "H1", "D", "W"].some((k) => tfDone(w[k]));
const weekDots = (w) => [weekPrepared(w), !!weekZone(w).z || ["H4", "H1"].some((k) => w[k] && w[k].pos), !!(w.sc && w.sc.a)];
const zDir = (z) => (z && z.zone === "BISI" ? 1 : z && z.zone === "SIBI" ? -1 : 0);

/* la FVG retenue : H4 d'abord, sinon H1 ; elle doit être du bon côté du Fibonacci et ne pas être cassée */
function weekZone(w) {
  const bad = [];
  for (const k of ["H4", "H1"]) {
    const z = w[k], d = zDir(z); if (!d) continue;
    if (z.react === "Cassée (IFVG)") { bad.push(`La FVG ${k} est cassée`); continue; }
    if ((d === 1 && z.pos === "Premium") || (d === -1 && z.pos === "Discount")) { bad.push(`La FVG ${d === 1 ? "haussière" : "baissière"} ${k} est en ${z.pos.toLowerCase()}, elle n'est pas valide`); continue; }
    return { k, z, d, bad, fib: !!z.pos };
  }
  return { k: null, z: null, d: 0, bad };
}
/* tendance : ma FVG décide ; sans FVG notée (anciennes semaines), le biais écrit */
function weekDir(w) {
  const q = weekZone(w);
  if (q.d) return { d: q.d, why: q.fib ? "" : "Il reste à vérifier le Fibonacci : premium ou discount" };
  if (q.bad.length) return { d: 0, why: q.bad.join(". ") };
  const old = !["H4", "H1"].some((k) => w[k] && w[k].zone), d = old ? ["H4", "H1", "D", "W"].map((k) => bNum((w[k] || {}).biais)).find((x) => x) || 0 : 0;
  return { d, why: !d && weekPrepared(w) ? "Pas de FVG valable en H4 ni en H1" : "" };
}

/* boussole : ce que le DXY laisse attendre, et ce que l'analyse du marché dit */
function dxyCheck(wk, m) {
  const k = mkOf(m).dxy; if (!k) return null;
  const x = weekDir(getWeek(wk, "DXY")).d, d = weekDir(getWeek(wk, m)).d;
  if (!x || !d) return null;
  return { ok: d === x * k, dxy: x, attendu: x * k, d };
}

/* propose les scénarios à partir de CE QU'IL A ÉCRIT : pas d'invention, seulement ses niveaux et ses règles */
function weekScenarios(wk, m) {
  const w = getWeek(wk, m), { k: zk, z, d, bad } = weekZone(w);
  if (!d) return { err: bad.length ? `${bad.join(". ")} : pas de scénario à proposer. Je passe, ou j'attends une nouvelle FVG.` : "Note d'abord ta FVG en H4, ou en H1 si le H4 n'en a pas." };
  if (!z.pos) return { err: "Trace le Fibonacci et indique si ta FVG est en premium ou en discount : c'est ce qui la rend valide." };
  const sens = d === 1 ? "ACHATS" : "VENTES", side = d === 1 ? "sous" : "au-dessus de", edge = (d === 1 ? z.bot || z.top : z.top || z.bot) || "";
  const want = d === 1 ? "BSL" : "SSL", lq = ["H1", "H4", "D"].filter((k) => w[k] && w[k].liqT === want && w[k].liq).map((k) => `${want} ${k === "D" ? "Daily" : k} ${w[k].liq}`);
  return {
    sens,
    a: `Si le prix ${!z.react || z.react === "Pas encore touchée" ? "revient dans" : "est dans"} ma ${zTxt(z)} ${zk} (${z.pos.toLowerCase()}), prend une liquidité en M30 ou M15, puis qu'une bougie clôture au-delà de la FVG contraire (ou du breaker), je cherche des ${sens}. BE à 1R, objectif 1,5R${lq.length ? `, dans la direction de la ${lq[0]}` : ""}.`,
    inval: edge ? `Clôture ${zk} ${side} ${edge}` : "",
    obj: lq.length ? lq.join(", puis ") : "",
    b: `Si une bougie ${zk} clôture ${side} ${edge || "cette FVG"}, elle ne me donne plus ma tendance : mon scénario A est annulé. Je cherche une nouvelle FVG en H4, sinon en H1, avec le même filtre Fibonacci.`,
    c: `Tant que le prix n'est pas dans ma FVG, ou qu'aucune bougie n'a clôturé au-delà de la FVG contraire ou du breaker, je ne fais rien.`,
  };
}

/* ═════════ lecture automatique : remplit seulement les cases vides, sauf s'il demande de tout remplacer ═════════ */
async function weekRead(wk, m, force) {
  const x = await readMarket(m), w = JSON.parse(JSON.stringify(getWeek(wk, m))), dec = mkOf(m).pip ? 5 : m === "DXY" ? 3 : 2, r = (v) => (v == null ? "" : String(+v.toFixed(dec)));
  let n = 0;
  WTF.forEach(([k]) => {
    const { d, f, react, liq } = x.R[k];
    if (force) w[k] = { note: (w[k] || {}).note };
    const z = (w[k] = w[k] || {}), set = (key, v) => { if (v !== "" && v != null && !z[key]) { z[key] = v; n++; } };
    if (k === "D") set("biais", bTxt(d));
    else if (!z.zone) {
      if (!f) set("zone", "Aucune");
      else { set("zone", d === 1 ? "BISI" : "SIBI"); set("bot", r(f.bot)); set("top", r(f.top)); set("pos", f.side); set("react", WREACT[react < 0 ? 0 : react ? 1 : 2]); }
    }
    if (liq && !z.liq) { z.liqT = d === 1 ? "BSL" : "SSL"; set("liq", r(liq)); }
  });
  if (n) { w._auto = true; setWeek(wk, m, w); }
  return n;
}

/* ═════════ affichage ═════════ */
const wSeg = (name, opts, cur, lab = {}) => `<div class="seg wrap">${withCur(opts, cur).map((o) => `<label class="seg-opt"><input type="radio" name="${name}" value="${esc(o)}" ${cur === o ? "checked" : ""}><span>${esc(lab[o] || o)}</span></label>`).join("")}</div>`;

function weekCard(wk, m) {
  const w = getWeek(wk, m), k = mkOf(m), dir = weekDir(w), c = dxyCheck(wk, m), n = weekPrepared(w), dots = weekDots(w), q = weekZone(w);
  return `<button class="card wk-card ${m === W.m ? "active" : ""} ${w.prio === "Écarté" ? "off" : ""}" data-wm="${esc(m)}">
    <div class="wk-top"><b>${esc(m)}</b><span class="wk-dots" title="FVG, Fibonacci, scénarios">${dots.map((o) => `<i class="${o ? "on" : ""}"></i>`).join("")}</span></div>
    <div class="wk-nom">${esc(k.nom)}${k.ref ? " · boussole" : k.prio ? " · priorité" : ""}</div>
    <div class="chips">${dir.d ? `<span class="chip ${dir.d === 1 ? "ok" : "red"}">${q.k ? `FVG ${q.k} ` : ""}${dir.d === 1 ? "▲" : "▼"}</span>` : `<span class="chip dim">FVG ·</span>`}${q.z && q.z.pos ? `<span class="chip">${esc(q.z.pos)}</span>` : ""}</div>
    <div class="wk-foot ${c && !c.ok ? "warn" : ""}">${c && !c.ok ? "contredit le DXY" : w.prio ? esc(w.prio) : dir.d ? (dir.d === 1 ? "je cherche des achats" : "je cherche des ventes") : n ? "en observation" : "à préparer"}</div>
  </button>`;
}

function weekTfForm(wk, m, k) {
  const w = getWeek(wk, m), z = w[k] || {}, nm = wtfOf(w).find((t) => t[0] === k)[1], fvg = k === "H4" || k === "H1", d = zDir(z);
  const inp = (n, ph) => `<input type="text" inputmode="decimal" name="${n}" value="${esc(z[n] || "")}" placeholder="${ph}">`;
  const okPos = d && z.pos ? (d === 1 ? z.pos !== "Premium" : z.pos !== "Discount") : null;
  const liq = `<div class="row2"><div class="field"><span>Prochaine liquidité</span>${wSeg("liqT", ["BSL", "SSL"], z.liqT)}</div><label class="field"><span>Niveau</span>${inp("liq", "prix")}</label></div>`;
  const note = `<label class="field"><span>Mon analyse ${nm}</span><textarea name="note" rows="5" placeholder="Ce que je vois, avec mes mots…">${esc(z.note || "")}</textarea></label>
    <div class="actions"><button type="button" class="btn ghost" id="wkDict">${svg("mic")}<span>Dicter</span></button><span class="note" id="wkDictState"></span></div>`;
  // ce qui a été noté avec l'ancienne méthode reste enregistré, même sans case à l'écran
  const keep = Object.entries(z).filter(([a]) => (fvg ? ["biais", "phase"] : ["zone", "bot", "top", "pos", "react", "phase"]).includes(a)).map(([a, v]) => `<input type="hidden" name="${a}" value="${esc(v)}">`).join("");
  if (!fvg) return `<form id="wkForm" autocomplete="off" class="fields">${keep}
    <p class="note" style="margin:0">${k === "D" ? "Facultatif : un simple contexte. C'est ma FVG H4 (ou H1) qui donne ma tendance." : "Analyse Weekly faite avec l'ancienne méthode, gardée telle quelle."}</p>
    <div class="field"><span>Biais ${nm}</span>${wSeg("biais", ["Haussier", "Baissier", "Neutre"], z.biais)}</div>
    ${zTxt(z) ? `<p class="note" style="margin:0">Zone notée : ${esc(zTxt(z))}${z.pos ? ` · ${esc(z.pos)}` : ""}</p>` : ""}${liq}${note}</form>`;
  return `<form id="wkForm" autocomplete="off" class="fields">${keep}
    ${k === "H1" ? `<p class="note" style="margin:0">${zDir(w.H4) && weekZone(w).k === "H4" ? "Ta FVG H4 est valable : le H1 n'est pas nécessaire." : "Pas de FVG valable en H4 : je cherche ici, avec le même filtre."}</p>` : ""}
    <div class="field"><span>Ma FVG ${nm} : c'est elle qui donne ma tendance</span>${wSeg("zone", WZONES, z.zone, WZ)}</div>
    <div class="row2"><label class="field"><span>Bas de la FVG</span>${inp("bot", "prix")}</label><label class="field"><span>Haut de la FVG</span>${inp("top", "prix")}</label></div>
    <div class="field"><span>Fibonacci : elle est en</span>${wSeg("pos", ["Premium", "Discount"], z.pos)}</div>
    ${okPos == null ? "" : `<div class="rule ${okPos ? "soft" : ""}">${svg(okPos ? "tick" : "warn", "ic")}<div>${okPos ? `<b>Zone valide.</b> Je cherche des ${d === 1 ? "achats" : "ventes"}.` : `<b>Zone non valide.</b> Une FVG ${d === 1 ? "haussière doit être en discount" : "baissière doit être en premium"} : je passe à autre chose.`}</div></div>`}
    <div class="field"><span>Ce que le prix y a fait</span>${wSeg("react", WREACT, z.react)}</div>
    ${liq}${note}
  </form>`;
}

function weekScForm(wk, m) {
  const w = getWeek(wk, m), s = w.sc || {}, c = dxyCheck(wk, m), dir = weekDir(w), ref = mkOf(m).ref;
  const ta = (n, l, ph, rows = 3) => `<label class="field"><span>${l}</span><textarea name="${n}" rows="${rows}" placeholder="${ph}">${esc(s[n] || "")}</textarea></label>`;
  return `<form id="wkSc" autocomplete="off" class="fields">
    ${dir.why ? `<div class="rule">${svg("warn", "ic")}<div><b>${esc(dir.why)}.</b></div></div>` : ""}
    ${c ? `<div class="rule ${c.ok ? "soft" : ""}">${svg(c.ok ? "tick" : "warn", "ic")}<div>${c.ok ? `<b>Cohérent avec le DXY</b> (${bTxt(c.dxy).toLowerCase()}).` : `<b>Contredit ton DXY.</b> Tu vois le dollar ${bTxt(c.dxy).toLowerCase()}, ce qui pousse en général ${esc(m)} à la ${c.attendu === 1 ? "hausse" : "baisse"}, mais ton analyse dit l'inverse. Revois l'un des deux, ou reste en observation.`}</div></div>` : ""}
    ${ref ? `<p>Le DXY ne se trade pas. Son scénario te dit quoi attendre sur EURUSD, GBPUSD et l'or.</p>` : `<div class="field"><span>Cette semaine, ce marché est</span>${wSeg("prio", WPRIO, w.prio)}</div>`}
    <div class="actions"><button type="button" class="btn red" id="wkPropose">${svg("refresh")}<span>${s.a ? "Refaire la proposition" : "Proposer mes scénarios"}</span></button></div>
    <p class="note" style="margin:0">La proposition reprend seulement ta FVG, ton Fibonacci et tes niveaux. Corrige-la avec tes mots.</p>
    ${ta("a", "Scénario A · le principal", "Si… alors…")}
    <div class="row2"><label class="field"><span>Invalidation</span><input name="inval" value="${esc(s.inval || "")}" placeholder="ex. clôture H4 au-dessus de…"></label>
    <label class="field"><span>Liquidité visée</span><input name="obj" value="${esc(s.obj || "")}" placeholder="ex. SSL H4…"></label></div>
    ${s.modele ? `<input type="hidden" name="modele" value="${esc(s.modele)}">` : ""}
    ${ta("b", "Scénario B · si A est invalidé", "Si… alors…")}
    ${ta("c", "Quand je ne fais rien", "Entre ces deux niveaux, j'observe…", 2)}
    ${wk < mondayOf(isoToday()) || (wk === mondayOf(isoToday()) && [5, 6, 0].includes(weekdayOf(isoToday()))) ? `<div class="field"><span>Fin de semaine : qu'est-ce qui s'est joué ?</span>${wSeg("res", ["Scénario A", "Scénario B", "Ni l'un ni l'autre"], w.res)}</div>` : ""}
  </form>`;
}

/* la feuille de la semaine : à relire chaque matin, ou à imprimer */
function weekPlan(wk) {
  const ms = WEEK_MARKETS.filter((m) => weekPrepared(getWeek(wk, m)) && getWeek(wk, m).prio !== "Écarté").sort((a, b) => WPRIO.indexOf(getWeek(wk, a).prio || WPRIO[1]) - WPRIO.indexOf(getWeek(wk, b).prio || WPRIO[1]));
  if (!ms.length) return `<div class="card empty"><h2>Rien de préparé pour cette semaine</h2><p>Commence par le DXY : il te dira quoi attendre sur le forex et l'or.</p></div>`;
  return `<div class="grid g2">${ms.map((m) => {
    const w = getWeek(wk, m), s = w.sc || {}, c = dxyCheck(wk, m), q = weekZone(w), dir = weekDir(w).d;
    return `<section class="card wk-plan"><div class="sec-head"><h2 style="margin:0">${esc(m)}</h2><div class="chips">${mkOf(m).prio ? `<span class="chip gold">priorité</span>` : ""}<span class="chip ${dir === 1 ? "ok" : dir === -1 ? "red" : "dim"}">${dir === 1 ? "Achats" : dir === -1 ? "Ventes" : "Pas de tendance"}</span></div></div>
      ${q.z ? `<p class="note">${esc(zTxt(q.z))} ${q.k}${q.z.pos ? ` · ${esc(q.z.pos.toLowerCase())}` : ""}</p>` : ""}
      ${w.prio ? `<div class="kicker" style="margin-bottom:8px">${esc(w.prio)}</div>` : ""}
      ${c && !c.ok ? `<p class="neg">Contredit le DXY.</p>` : ""}
      ${s.a ? `<p><b>A.</b> ${esc(s.a)}</p>` : `<p class="note">Scénarios pas encore écrits.</p>`}
      ${s.inval || s.obj ? `<p class="note">${s.inval ? `Invalidation : <b>${esc(s.inval)}</b>` : ""}${s.inval && s.obj ? "<br>" : ""}${s.obj ? `Objectif : <b>${esc(s.obj)}</b>` : ""}</p>` : ""}
      ${s.b ? `<p><b>B.</b> ${esc(s.b)}</p>` : ""}
      <button class="btn ghost noprint" data-wgo="${esc(m)}">Ouvrir</button></section>`;
  }).join("")}</div>`;
}

function pageSemaine() {
  if (!W.week) W.week = weekDefault();
  if (!WEEK_MARKETS.includes(W.m)) W.m = "DXY";
  const wk = W.week, m = W.m, w = getWeek(wk, m), k = mkOf(m), ready = WEEK_MARKETS.filter((x) => (getWeek(wk, x).sc || {}).a).length;
  const head = pageHead("Préparation", `Semaine du ${weekLabel(wk)}`, "Un marché à la fois : ma FVG H4, le H1 si besoin, le Fibonacci, puis mes scénarios. DXY d'abord, ensuite mes priorités : or, BTC, NASDAQ.",
    `<div class="actions noprint"><button class="btn ghost" data-wk="-7" aria-label="Semaine d'avant">←</button><button class="btn ghost" data-wk="7" aria-label="Semaine d'après">→</button><button class="btn ${W.plan ? "red" : ""}" id="wkPlan">${W.plan ? "Revenir à l'analyse" : "Voir mon plan"}</button>${W.plan ? `<button class="btn ghost" id="wkPrint">Imprimer / PDF</button>` : ""}</div>`);
  if (W.plan) return head + weekPlan(wk);

  const evs = uniqEv(getEvents().filter((e) => e.prem !== false && e.date >= wk && e.date <= addDays(wk, 4) && k.cur.includes(e.cur || "USD"))).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const bad = [0, 1, 2, 3, 4].map((i) => addDays(wk, i)).map((d) => [d, dayQuality(d, m)]).filter(([, q]) => q.k === "bad");
  const tfs = wtfOf(w); if (W.step !== "S" && !tfs.some((t) => t[0] === W.step)) W.step = "H4";
  const steps = [...tfs.map(([a, b]) => [a, b]), ["S", "Scénarios"]], iv = (tfs.find((t) => t[0] === W.step) || WTF[0])[2];
  const i = steps.findIndex((s) => s[0] === W.step), next = steps[i + 1], mi = WEEK_MARKETS.indexOf(m), nextM = WEEK_MARKETS[mi + 1];
  return `${head}
  <div class="wk-bar"><i style="width:${(ready / WEEK_MARKETS.length) * 100}%"></i></div>
  <p class="note" style="margin:6px 0 14px">${ready} marché${ready > 1 ? "s" : ""} sur ${WEEK_MARKETS.length} avec un scénario prêt.</p>
  <div class="wk-cards">${WEEK_MARKETS.map((x) => weekCard(wk, x)).join("")}</div>

  <div class="sec-head" style="margin:22px 0 12px"><h2 style="margin:0">${esc(m)} <span class="note wk-nm">${esc(k.nom)}</span></h2>
    ${k.auto ? `<button class="btn ghost" id="wkRead" ${W.busy ? "disabled" : ""}>${svg("analyse")}<span>${W.busy ? "Lecture en cours…" : "Lire le marché pour moi"}</span></button>` : ""}</div>
  ${w._auto ? `<p class="note" style="color:var(--warn);margin-top:-4px">Des cases ont été remplies par la lecture automatique : vérifie-les sur ton graphique.</p>` : ""}
  <div class="wk-work">
    <div class="wk-left">${k.auto ? `<div class="seg tr-seg"><button data-wv="trace" class="${W.view === "trace" ? "on" : ""}">Tracé</button><button data-wv="tv" class="${W.view === "tv" ? "on" : ""}">TradingView</button></div>` : `<p class="note" style="margin-top:0">Pas de bougies gratuites pour ${esc(m)} : l'application ne peut pas le lire ni tracer dessus. Analyse-le sur le graphique.</p>`}
      ${k.auto && W.view === "trace" && W.step !== "W" ? traceHtml(m, w) : tvChart(m, iv, 460)}
      ${bad.length ? `<div class="rule" style="margin-top:12px">${svg("warn", "ic")}<div>${bad.map(([d, q]) => `<b>${esc(dateFr(d))} : à éviter.</b> ${esc(q.reasons.find((r) => r.k === "bad").t)}`).join("<br>")}</div></div>` : ""}
      <section class="card" style="margin-top:12px"><h3>Annonces de la semaine</h3>${evs.length ? evs.map((e) => `<div class="ses-ev"><b>${esc(new Date(e.date + "T12:00:00Z").toLocaleDateString("fr-CA", { weekday: "short", timeZone: "UTC" }))} ${esc(e.time)}</b><span>${esc(e.title)}</span><em>${esc(e.cur || "USD")}</em></div>`).join("") : `<p class="note">Aucune annonce importante connue pour ce marché. Le calendrier de la semaine arrive le dimanche.</p>`}</section>
    </div>
    <section class="card wk-form">
      <div class="seg wk-steps" role="tablist" style="grid-template-columns:repeat(${steps.length},minmax(0,1fr))">${steps.map(([a, b]) => `<button data-wst="${a}" class="${W.step === a ? "on" : ""}">${b}${(a === "S" ? w.sc && w.sc.a : tfDone(w[a])) ? " ✓" : ""}</button>`).join("")}</div>
      ${W.step === "S" ? weekScForm(wk, m) : weekTfForm(wk, m, W.step)}
      <div class="actions" style="margin-top:16px"><button class="btn red" id="wkNext">${next ? `Continuer : ${next[1]}` : nextM ? `Marché suivant : ${esc(nextM)}` : "Voir mon plan"}</button><span class="note" id="wkSaved">Enregistré automatiquement.</span></div>
    </section>
  </div>`;
}

/* redessine tout sauf le graphique, pour qu'il ne se recharge pas à chaque clic */
function weekRefresh(view) {
  const work = view.querySelector(".wk-work"), y = window.scrollY, t = document.createElement("div");
  t.innerHTML = pageSemaine();
  const nw = t.querySelector(".wk-work");
  if (!work || !nw) { render(); window.scrollTo(0, y); return; }
  const strip = (view.querySelector(".wk-cards") || {}).scrollLeft || 0;
  const left = work.querySelector(".wk-left"), nl = nw.querySelector(".wk-left"), fr = left.querySelector("iframe"), nf = nl.querySelector("iframe");
  [...view.children].forEach((c) => { if (c !== work) c.remove(); });
  [...t.children].forEach((c) => { if (c !== nw) view.insertBefore(c, work); });
  if (fr && nf) {
    if (fr.getAttribute("src") !== nf.getAttribute("src")) fr.setAttribute("src", nf.getAttribute("src"));
    [...left.children].forEach((c) => { if (c !== fr) c.remove(); });
    let past = false;
    [...nl.children].forEach((c) => { if (c === nf) past = true; else if (past) left.appendChild(c); else left.insertBefore(c, fr); });
  } else left.replaceWith(nl);
  work.querySelector(".wk-form").replaceWith(nw.querySelector(".wk-form"));
  window.scrollTo(0, y);
  const ns = view.querySelector(".wk-cards"), act = ns.querySelector(".active");
  ns.scrollLeft = strip;
  if (act && (act.offsetLeft < ns.scrollLeft || act.offsetLeft + act.offsetWidth > ns.scrollLeft + ns.clientWidth)) ns.scrollLeft = act.offsetLeft - 16;
  BINDS.semaine(view);
}

BINDS.semaine = (view) => {
  const wk = W.week, m = W.m, q = (s) => view.querySelector(s), all = (s, f) => view.querySelectorAll(s).forEach(f);
  const keep = () => weekRefresh(view);
  all("[data-wk]", (b) => b.addEventListener("click", () => { W.week = addDays(W.week, +b.dataset.wk); render(); }));
  all("[data-wm]", (b) => b.addEventListener("click", () => { W.m = b.dataset.wm; W.step = "H4"; keep(); }));
  all("[data-wgo]", (b) => b.addEventListener("click", () => { W.m = b.dataset.wgo; W.step = "S"; W.plan = false; render(); }));
  all("[data-wst]", (b) => b.addEventListener("click", () => { W.step = b.dataset.wst; keep(); }));
  q("#wkPlan").addEventListener("click", () => { W.plan = !W.plan; render(); window.scrollTo(0, 0); });
  q("#wkPrint") && q("#wkPrint").addEventListener("click", () => window.print());
  q("#wkNext") && q("#wkNext").addEventListener("click", () => {
    const st = [...wtfOf(getWeek(wk, m)).map((t) => t[0]), "S"], i = st.indexOf(W.step), nm = WEEK_MARKETS[WEEK_MARKETS.indexOf(m) + 1];
    if (W.step !== "S") W.step = st[i + 1]; else if (nm) { W.m = nm; W.step = "H4"; } else { W.plan = true; window.scrollTo(0, 0); }
    keep();
  });
  const redraw = () => { const v = document.querySelector("#view"); if (current() === "semaine" && !W.plan && v.querySelector(".wk-work")) weekRefresh(v); };
  const lire = async (force) => {
    W.busy = true; W.view = "trace"; if (W.step === "D" || W.step === "W") W.step = "H4"; // là où l'outil Long / Short est lisible
    TR.err = null; delete TR.data[m]; keep();
    try { const n = await weekRead(wk, m, force); toast(n ? `Tracé prêt, et ${n} cases remplies. Vérifie-les sur ton graphique.` : "Tracé prêt. Tes cases étaient déjà remplies : je n'ai rien changé.", 5000); }
    catch (e) { TR.err = { m, t: e.message || String(e) }; }
    W.busy = false; redraw();
  };
  q("#wkRead") && q("#wkRead").addEventListener("click", () => lire(false));
  q("#trUse") && q("#trUse").addEventListener("click", () => { if (confirm("Remplacer tes FVG, zones et niveaux par ceux de l'application ? Tes textes d'analyse restent.")) lire(true); });
  q("#trRisk") && q("#trRisk").addEventListener("click", () => {
    const P = TR.data[m].P, r = (v) => String(+v.toFixed(mkOf(m).pip ? 5 : 2)), t = TR.data[m].F.t1;
    Object.assign(RK, { m, sens: P.d === 1 ? "Achat" : "Vente", en: r(P.en), sl: r(P.sl), tp: t ? r(t.p) : "" }); DB.set("riskForm", RK);
    location.hash = "#checklist"; setTimeout(() => { const e = document.querySelector("[data-rkout]"); e && e.scrollIntoView({ block: "center" }); }, 500);
  });
  q("#trRetry") && q("#trRetry").addEventListener("click", () => { TR.err = null; keep(); });
  all("[data-wv]", (b) => b.addEventListener("click", () => { W.view = b.dataset.wv; keep(); }));
  if (q("#trChart")) {
    if (TR.data[m]) traceMount(m, W.step === "S" ? (TR.data[m].F.z || { k: "H4" }).k : W.step);
    else if (!W.busy && !(TR.err && TR.err.m === m)) readMarket(m).catch((e) => { TR.err = { m, t: e.message || String(e) }; }).then(() => { if (W.m === m) redraw(); });
  }

  // enregistrement automatique ; un choix redessine la page, le texte non (pour ne pas perdre le curseur)
  const bindForm = (f, write) => {
    if (!f) return;
    let tm = null;
    const save = (re) => { clearTimeout(tm); const v = {}; for (const [a, b] of new FormData(f).entries()) if (String(b).trim() !== "") v[a] = String(b); write(v); const s = q("#wkSaved"); if (s) s.textContent = "Enregistré ✓"; if (re) keep(); };
    f.addEventListener("submit", (e) => e.preventDefault());
    f.addEventListener("input", (e) => { if (e.target.type !== "radio") { clearTimeout(tm); tm = setTimeout(() => save(false), 400); } });
    f.addEventListener("change", (e) => save(e.target.type === "radio"));
    return save;
  };
  const tf = q("#wkForm"), saveTf = bindForm(tf, (v) => setWeek(wk, m, Object.assign({}, getWeek(wk, m), { [W.step]: v })));
  bindForm(q("#wkSc"), (v) => { const { prio, res, ...sc } = v; const w = Object.assign({}, getWeek(wk, m), { sc }); if (prio) w.prio = prio; if (res) w.res = res; setWeek(wk, m, w); });
  const dic = q("#wkDict");
  dic && dic.addEventListener("click", () => { toggleDict(tf.note, q("#wkDictState"), dic); if (REC) REC.addEventListener("end", () => { if (document.body.contains(tf)) saveTf(false); }); });
  const pr = q("#wkPropose");
  pr && pr.addEventListener("click", () => {
    const p = weekScenarios(wk, m);
    if (p.err) { toast(p.err, 6000); return; }
    const w = getWeek(wk, m);
    if (w.sc && w.sc.a && !confirm("Remplacer les scénarios déjà écrits par une nouvelle proposition ?")) return;
    setWeek(wk, m, Object.assign({}, w, { sc: { a: p.a, b: p.b, c: p.c, inval: p.inval, obj: p.obj }, prio: w.prio || WPRIO[0] }));
    keep();
  });
};
PAGES.semaine = pageSemaine;

/* rappel du plan de la semaine, affiché dans la préparation du jour */
function weekReminder(date, m) {
  const w = getWeek(mondayOf(date), m), s = w.sc || {};
  if (!s.a) return `<div class="rule soft" style="margin-bottom:16px">${svg("semaine", "ic")}<div>Pas encore de scénario de la semaine pour ${esc(m)}. <a href="#semaine" class="lnk">Le préparer</a></div></div>`;
  const c = dxyCheck(mondayOf(date), m);
  return `<section class="card" style="margin-bottom:16px"><div class="sec-head"><h3 style="margin:0">Mon scénario de la semaine · ${esc(m)}</h3>${w.prio ? `<span class="chip ${w.prio === "À trader" ? "ok" : "dim"}">${esc(w.prio)}</span>` : ""}</div>
    <p style="color:var(--txt)">${esc(s.a)}</p>${s.inval || s.obj ? `<p class="note">${[s.inval && "Invalidation : " + esc(s.inval), s.obj && "Objectif : " + esc(s.obj)].filter(Boolean).join(" · ")}</p>` : ""}${c && !c.ok ? `<p class="neg">Attention : contredit ton DXY.</p>` : ""}</section>`;
}
