/* Module S — Préparation de la semaine : pour chaque marché le biais journalier (Daily), la FVG H4 (sinon H1) dans le même sens, son filtre Fibonacci,
   puis les scénarios « si / alors ». Le DXY sert de boussole pour le forex et l'or. Aucun signal : c'est son analyse, rangée. */
"use strict";

const W = { week: null, m: null, step: "D", plan: false, busy: false };
const WTF = [["D", "Daily", "D"], ["H4", "H4", "240"], ["H1", "H1", "60"]];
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

/* la FVG retenue : H4 d'abord, sinon H1 ; elle doit suivre le biais journalier, être du bon côté du Fibonacci et ne pas être cassée */
function weekZone(w) {
  const bad = [], b = bNum((w.D || {}).biais);
  for (const k of ["H4", "H1"]) {
    const z = w[k], d = zDir(z); if (!d) continue;
    if (z.react === "Cassée (IFVG)") { bad.push(`La FVG ${k} est cassée`); continue; }
    if ((d === 1 && z.pos === "Premium") || (d === -1 && z.pos === "Discount")) { bad.push(`La FVG ${d === 1 ? "haussière" : "baissière"} ${k} est en ${z.pos.toLowerCase()}, elle n'est pas valide`); continue; }
    if (b && d !== b) { bad.push(`La FVG ${d === 1 ? "haussière" : "baissière"} ${k} va contre mon biais journalier ${b === 1 ? "haussier" : "baissier"}`); continue; }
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
    a: `${bNum((w.D || {}).biais) ? `Mon Daily est ${d === 1 ? "haussier" : "baissier"}. ` : ""}Si le prix arrive dans ma ${zTxt(z)} ${zk} (${z.pos.toLowerCase()}), prend une liquidité en ${ltfT()}, puis qu'une bougie clôture au-delà de la FVG contraire (ou du breaker), je cherche des ${sens}. ${beOn() ? "BE à 1R, objectif" : "Objectif"} ${rT(PLAN.tp)}${lq.length ? `, dans la direction de la ${lq[0]}` : ""}.`,
    inval: edge ? `Clôture ${zk} ${side} ${edge}` : "",
    obj: lq.length ? lq.join(", puis ") : "",
    b: `Si une bougie ${zk} clôture ${side} ${edge || "cette FVG"}, elle ne me donne plus ma tendance : mon scénario A est annulé. Je cherche une nouvelle FVG en H4, sinon en H1, toujours dans le sens de mon Daily et avec le même filtre Fibonacci.`,
    c: `Tant que le prix n'est pas dans ma FVG, ou qu'aucune bougie n'a clôturé au-delà ${RULE.confs.length === 2 ? "de la FVG contraire ou du breaker" : RULE.confs[0] === "IFVG" ? "de la FVG contraire" : "du breaker"}, je ne fais rien.`,
  };
}

/* ═════════ lecture automatique : remplit seulement les cases vides, sauf s'il demande de tout remplacer ═════════ */
async function weekRead(wk, m, force) {
  await anGet(m);
  const x = trData(m), w = JSON.parse(JSON.stringify(getWeek(wk, m))), dec = mkOf(m).pip ? 5 : m === "DXY" ? 3 : 2, r = (v) => (v == null ? "" : String(+v.toFixed(dec)));
  let n = 0;
  WTF.filter(([k]) => x.R[k]).forEach(([k]) => {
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

function weekTile(wk, m) {
  const w = getWeek(wk, m), k = mkOf(m), { d } = weekDir(w), c = dxyCheck(wk, m);
  const st = c && !c.ok ? "Contredit le DXY" : w.prio === "Écarté" ? "Écarté" : d ? (d === 1 ? "Achats" : "Ventes") : weekPrepared(w) ? "Je passe" : k.ref ? "Boussole" : "À préparer";
  return viTile({ m, attr: "data-wm", on: m === W.m, d, off: w.prio === "Écarté", st, warn: c && !c.ok, n: weekDots(w), tot: 3 });
}
/* la semaine en cinq jours : quand je trade, quand j'évite, et les annonces de ce marché */
function weekDays(wk, m, cls = "card ") {
  const k = mkOf(m), days = k.days && k.days.length ? k.days : [2, 3, 4], today = isoToday();
  const evs = uniqEv(getEvents().filter((e) => e.prem !== false && k.cur.includes(e.cur || "USD")));
  return `<section class="${cls}wd" aria-label="Ma semaine jour par jour">${[0, 1, 2, 3, 4].map((i) => addDays(wk, i)).map((d) => {
    const q = dayQuality(d, m), plan = days.includes(weekdayOf(d)), l = evs.filter((e) => e.date === d).sort((a, b) => a.time.localeCompare(b.time));
    const st = q.k === "bad" ? ["bad", "À éviter"] : !plan ? ["off", "Repos"] : q.k === "warn" ? ["warn", "Prudence"] : ["ok", "Je trade"], why = q.k === "bad" ? (q.reasons.find((r) => r.k === "bad") || {}).s : "";
    return `<div class="wd-${st[0]} ${d === today ? "now" : ""} ${d < today ? "old" : ""}"><small>${esc(new Date(d + "T12:00:00Z").toLocaleDateString("fr-CA", { weekday: "short", timeZone: "UTC" }).replace(".", ""))}</small><strong>${+d.slice(8)}</strong><b>${st[1]}</b><p>${why ? `<span>${esc(why)}</span>` : ""}${l.slice(0, 2).map((e) => `<span><em>${esc(e.time)}</em> ${esc(e.title)}</span>`).join("")}${l.length > 2 ? `<span>+ ${l.length - 2} autre${l.length > 3 ? "s" : ""}</span>` : ""}</p></div>`;
  }).join("")}</section>`;
}

/* en haut de page : où j'en suis, et le prochain geste */
function weekHero(wk, m) {
  const done = WEEK_MARKETS.filter((x) => (getWeek(wk, x).sc || {}).a), next = WEEK_MARKETS.find((x) => !done.includes(x)), n = done.length, tot = WEEK_MARKETS.length;
  const t = !n ? "Je commence par le dollar" : next ? `Il me reste ${tot - n} marché${tot - n > 1 ? "s" : ""}` : "Ma semaine est prête", s = !n ? "Le DXY est ma boussole pour l'or et le forex." : next ? "Un marché à la fois : le Daily, ma zone, mes scénarios." : "Je relis mon plan chaque matin avant ma session.";
  return `<section class="card wh ${next ? "" : "n-go"}"><div class="wh-t">${viRing(n, tot, "prêts", next ? "" : "ok")}<div><h2>${t}</h2><p>${s}</p>${next ? `<button type="button" class="btn red" data-wnext="${esc(next)}">Préparer ${esc(next)}</button>` : `<button type="button" class="btn red" data-wplan>Voir mon plan</button>`}</div></div>${weekDays(wk, m, "")}</section>`;
}

function weekTfForm(wk, m, k) {
  const w = getWeek(wk, m), z = w[k] || {}, nm = wtfOf(w).find((t) => t[0] === k)[1], fvg = k === "H4" || k === "H1", d = zDir(z);
  const inp = (n, ph) => `<input type="text" inputmode="decimal" name="${n}" value="${esc(z[n] || "")}" placeholder="${ph}">`;
  const bd = bNum((w.D || {}).biais), con = fvg && d && bd && d !== bd, okPos = d && z.pos ? (d === 1 ? z.pos !== "Premium" : z.pos !== "Discount") : null;
  const liq = `<div class="row2"><div class="field"><span>Prochaine liquidité</span>${wSeg("liqT", ["BSL", "SSL"], z.liqT)}</div><label class="field"><span>Niveau</span>${inp("liq", "prix")}</label></div>`;
  const note = `<label class="field"><span>Mon analyse ${nm}</span><textarea name="note" rows="3" placeholder="Ce que je vois, avec mes mots…">${esc(z.note || "")}</textarea></label>
    <div class="actions"><button type="button" class="btn ghost" id="wkDict">${svg("mic")}<span>Dicter</span></button><span class="note" id="wkDictState"></span></div>`;
  // ce qui a été noté avec l'ancienne méthode reste enregistré, même sans case à l'écran
  const keep = Object.entries(z).filter(([a]) => (fvg ? ["biais", "phase"] : ["zone", "bot", "top", "pos", "react", "phase"]).includes(a)).map(([a, v]) => `<input type="hidden" name="${a}" value="${esc(v)}">`).join("");
  const more = (h) => `<details data-det="wkx" ${AN.open.wkx ? "open" : ""}><summary>Détails facultatifs</summary><div class="fields">${h}</div></details>`;
  if (!fvg) return `<form id="wkForm" autocomplete="off" class="fields">${keep}
    <p class="note">${k === "D" ? "Ma première étape : le sens du marché en Daily. Je ne garde ensuite que les FVG dans ce sens." : "Analyse Weekly faite avec l'ancienne méthode, gardée telle quelle."}</p>
    <div class="field"><span>Biais ${nm}</span>${wSeg("biais", ["Haussier", "Baissier", "Neutre"], z.biais)}</div>
    ${zTxt(z) ? `<p class="note">Zone notée : ${esc(zTxt(z))}${z.pos ? ` · ${esc(z.pos)}` : ""}</p>` : ""}${note}${more(liq)}</form>`;
  return `<form id="wkForm" autocomplete="off" class="fields">${keep}
    ${k === "H1" ? `<p class="note">${zDir(w.H4) && weekZone(w).k === "H4" ? "Ta FVG H4 est valable : le H1 n'est pas nécessaire." : "Pas de FVG valable en H4 : je cherche ici, avec le même filtre."}</p>` : ""}
    <div class="field"><span>Ma FVG ${nm}</span>${wSeg("zone", WZONES, z.zone, { BISI: "Haussière", SIBI: "Baissière", Aucune: "Aucune" })}</div>
    <div class="row2"><label class="field"><span>Bas</span>${inp("bot", "prix")}</label><label class="field"><span>Haut</span>${inp("top", "prix")}</label></div>
    <div class="field"><span>Fibonacci : elle est en</span>${wSeg("pos", ["Premium", "Discount"], z.pos)}</div>
    ${con ? `<p class="pf-f k-bad">Contre mon Daily ${bd === 1 ? "haussier" : "baissier"} : je passe.</p>` : okPos == null ? "" : `<p class="pf-f ${okPos ? "k-ok" : "k-bad"}">${okPos ? `Valable : je cherche des ${d === 1 ? "achats" : "ventes"}.` : `Pas valable : une FVG ${d === 1 ? "haussière doit être en discount" : "baissière doit être en premium"}. Je passe.`}</p>`}
    ${note}${more(`<div class="field"><span>Ce que le prix y a fait</span>${wSeg("react", WREACT, z.react)}</div>${liq}`)}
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
  return `${weekDays(wk, "XAUUSD")}<div class="grid g2">${ms.map((m) => {
    const w = getWeek(wk, m), s = w.sc || {}, c = dxyCheck(wk, m), q = weekZone(w), { d, why } = weekDir(w);
    return `<section class="card tr-c wk-plan t-${d === 1 ? "up" : d ? "dn" : "no"}"><div class="sec-head"><div><small>${esc(m)}${w.prio ? ` · ${esc(w.prio.toLowerCase())}` : mkOf(m).prio ? " · priorité" : ""}</small><h2>${d === 1 ? "Je cherche des achats" : d ? "Je cherche des ventes" : "Je passe"}</h2></div><button type="button" class="btn ghost noprint" data-wgo="${esc(m)}">Ouvrir</button></div>
      <p class="note">${q.z ? `${esc(zTxt(q.z))} en ${q.k}${q.z.pos ? `, ${esc(q.z.pos.toLowerCase())}` : ""}` : esc(why)}</p>
      ${c && !c.ok ? `<p class="k-warn">Contredit le DXY.</p>` : ""}
      ${s.a ? `<div class="tr-ab"><div><b class="tr-a">A</b><p>${esc(s.a)}</p></div>${s.b ? `<div><b class="tr-b">B</b><p>${esc(s.b)}</p></div>` : ""}</div>` : `<p>Scénarios pas encore écrits.</p>`}
      ${s.inval || s.obj ? `<div class="tr-pg two">${s.inval ? `<div class="sl"><span>Annulé si</span><b>${esc(s.inval)}</b></div>` : ""}${s.obj ? `<div class="tp"><span>Liquidité visée</span><b>${esc(s.obj)}</b></div>` : ""}</div>` : ""}</section>`;
  }).join("")}</div>`;
}

function pageSemaine() {
  if (!W.week) W.week = weekDefault();
  if (!WEEK_MARKETS.includes(W.m)) W.m = "DXY";
  const wk = W.week, m = W.m, w = getWeek(wk, m), k = mkOf(m), can = anCan(m);
  const head = pageHead("Préparation", "Ma semaine", `Du ${weekLabel(wk)}`,
    `<div class="actions noprint"><button type="button" class="btn ghost" data-wk="-7" aria-label="Semaine d'avant">←</button><button type="button" class="btn ghost" data-wk="7" aria-label="Semaine d'après">→</button><button type="button" class="btn ${W.plan ? "red" : ""}" id="wkPlan">${W.plan ? "Revenir à l'analyse" : "Voir mon plan"}</button>${W.plan ? `<button type="button" class="btn ghost" id="wkPrint">Imprimer / PDF</button>` : ""}</div>`);
  if (W.plan) return head + weekPlan(wk);

  const tfs = wtfOf(w); if (W.step !== "S" && !tfs.some((t) => t[0] === W.step)) W.step = "D";
  const steps = [...tfs.map(([a, b]) => [a, b]), ["S", "Scénarios"]];
  const i = steps.findIndex((s) => s[0] === W.step), next = steps[i + 1], nextM = WEEK_MARKETS[WEEK_MARKETS.indexOf(m) + 1];
  return `${head}
  ${weekHero(wk, m)}
  <div class="mts">${WEEK_MARKETS.map((x) => weekTile(wk, x)).join("")}</div>
  <div class="anw ww">
    <div class="pw-l">${anCard(m)}${trHtml(m, w)}</div>
    <section class="card wk-form">
      <div class="wf-h">${viBadge(m)}<div><small>Mon analyse</small><h2>${esc(k.nom)}</h2></div></div>
      ${can ? `<button type="button" class="btn ghost wk-read" id="wkRead" ${W.busy ? "disabled" : ""}>${W.busy ? "Lecture en cours…" : "Remplir avec la lecture de l'application"}</button>` : ""}
      ${w._auto ? `<p class="note k-warn">Des cases viennent de la lecture automatique : vérifie-les.</p>` : ""}
      <div class="wk-steps" role="group" aria-label="Étapes de mon analyse" style="grid-template-columns:repeat(${steps.length},minmax(0,1fr))">${steps.map(([a, b], j) => { const ok = a === "S" ? w.sc && w.sc.a : tfDone(w[a]); return `<button type="button" data-wst="${a}" class="${W.step === a ? "on" : ""} ${ok ? "ok" : ""}" aria-pressed="${W.step === a}"><i>${ok ? "✓" : j + 1}</i>${b}</button>`; }).join("")}</div>
      ${W.step === "S" ? weekScForm(wk, m) : weekTfForm(wk, m, W.step)}
      <div class="actions" style="margin-top:16px"><button type="button" class="btn red" id="wkNext">${next ? `Continuer : ${next[1]}` : nextM ? `Marché suivant : ${esc(nextM)}` : "Voir mon plan"}</button><span class="note" id="wkSaved">Enregistré automatiquement.</span></div>
    </section>
  </div>`;
}

BINDS.semaine = (view) => {
  const wk = W.week, m = W.m, q = (s) => view.querySelector(s), all = (s, f) => view.querySelectorAll(s).forEach(f);
  const keep = () => (W.plan ? render() : softRender());
  all("[data-wk]", (b) => b.addEventListener("click", () => { W.week = addDays(W.week, +b.dataset.wk); render(); }));
  all("[data-wm]", (b) => b.addEventListener("click", () => { W.m = b.dataset.wm; W.step = "D"; AN.tf = null; viSwap(); keep(); }));
  const goM = (x) => { W.m = x; W.step = "D"; AN.tf = null; viSwap(); keep(); const f = view.querySelector(".wk-form"); if (f && f.getBoundingClientRect().top > innerHeight * .6) f.scrollIntoView({ behavior: "smooth", block: "start" }); };
  all("[data-wnext]", (b) => b.addEventListener("click", () => goM(b.dataset.wnext)));
  all("[data-wplan]", (b) => b.addEventListener("click", () => { W.plan = true; render(); window.scrollTo(0, 0); }));
  all("[data-wgo]", (b) => b.addEventListener("click", () => { W.m = b.dataset.wgo; W.step = "S"; W.plan = false; AN.tf = null; render(); window.scrollTo(0, 0); }));
  all("[data-wst]", (b) => b.addEventListener("click", () => { W.step = b.dataset.wst; if (AN.tf !== "TV" && ["D", "H4", "H1"].includes(W.step)) AN.tf = W.step; keep(); }));
  all("details[data-det]", (d) => d.addEventListener("toggle", () => { AN.open[d.dataset.det] = d.open; }));
  q("#wkPlan").addEventListener("click", () => { W.plan = !W.plan; render(); window.scrollTo(0, 0); });
  q("#wkPrint") && q("#wkPrint").addEventListener("click", () => window.print());
  q("#wkNext") && q("#wkNext").addEventListener("click", () => {
    const st = [...wtfOf(getWeek(wk, m)).map((t) => t[0]), "S"], i = st.indexOf(W.step), nm = WEEK_MARKETS[WEEK_MARKETS.indexOf(m) + 1];
    if (W.step !== "S") { W.step = st[i + 1]; if (["H4", "H1"].includes(W.step) && AN.tf !== "TV") AN.tf = W.step; } else if (nm) { W.m = nm; W.step = "D"; AN.tf = null; } else { W.plan = true; window.scrollTo(0, 0); }
    keep();
  });
  const lire = async (force) => {
    W.busy = true; delete AN.err[m]; keep();
    try { const n = await weekRead(wk, m, force); toast(n ? `${n} cases remplies. Vérifie-les sur ton graphique.` : "Tes cases étaient déjà remplies : je n'ai rien changé.", 5000); }
    catch (e) { toast("Lecture impossible : " + (e.message || e), 6000); }
    W.busy = false; if (current() === "semaine") keep();
  };
  q("#wkRead") && q("#wkRead").addEventListener("click", () => lire(false));
  q("#trUse") && q("#trUse").addEventListener("click", () => { if (confirm("Remplacer tes FVG, zones et niveaux par ceux de l'application ? Tes textes d'analyse restent.")) lire(true); });
  q("#trRisk") && q("#trRisk").addEventListener("click", () => {
    const { P, F } = trData(m), r = (v) => String(+v.toFixed(mkOf(m).pip ? 5 : 2));
    Object.assign(RK, { m, sens: P.d === 1 ? "Achat" : "Vente", en: r(P.en), sl: r(P.sl), tp: F.t1 ? r(F.t1.p) : "" }); DB.set("riskForm", RK);
    location.hash = "#checklist"; setTimeout(() => { const e = document.querySelector("[data-rkout]"); e && e.scrollIntoView({ block: "center" }); }, 500);
  });
  if (!W.plan) bindCard(view, m);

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
  if (!s.a) return `<div class="rule soft">${svg("semaine", "ic")}<div>Pas encore de scénario de la semaine pour ${esc(m)}. <a href="#semaine" class="lnk">Le préparer</a></div></div>`;
  const c = dxyCheck(mondayOf(date), m);
  return `<section class="card tr-c"><small>Mon scénario de la semaine${w.prio ? ` · ${esc(w.prio.toLowerCase())}` : ""}</small>
    <div class="tr-ab"><div><b class="tr-a">A</b><p>${esc(s.a)}</p></div></div>${s.inval || s.obj ? `<p class="note">${[s.inval && "Annulé si : " + esc(s.inval), s.obj && "Liquidité visée : " + esc(s.obj)].filter(Boolean).join(" · ")}</p>` : ""}${c && !c.ok ? `<p class="k-warn">Attention : contredit ton DXY.</p>` : ""}</section>`;
}
