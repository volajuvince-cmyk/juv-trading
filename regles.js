/* Mes règles : chacun règle SA stratégie, toujours en Smart Money Concept. Tout le reste de l'application les suit
   (Analyse, alertes, Checklist, Journée, limites du jour). Sans réglage, ce sont celles de la Juv Stratégie 3.0, à l'identique.
   La liquidité prise et la cassure en clôture sont toujours demandées. */
"use strict";

const RG_BASE = { nom: "", day: true, pd: true, h4: true, h1: true, fib: true, clot: true, poi: ["FVG"], confs: ["IFVG", "Breaker"], ltf: ["M30", "M15"], cont: true, tp: 3, max: 3, trades: 2, losses: 2, lot: 0.01, risk: 0,
  ses: [["Londres", 120, 360], ["New York matin", 420, 660], ["New York après-midi", 780, 960]], days: [2, 3, 4], syn: [6], mk: null, perso: [] };
const RG_SES = { Asie: ["Asie", 1200, 1440], Londres: ["Londres", 120, 360], "New York matin": ["New York", 420, 660], "New York après-midi": ["NY 13h", 780, 960] };
const RG_KEYS = ["day", "pd", "h4", "h1", "fib", "cont", "clot"];
const RG = { open: false, d: null, txt: "" };
const rN = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
const rgCopy = (x) => JSON.parse(JSON.stringify(x));

const RG_TP = [1, 1.2, 1.3, 1.5, 2, 2.5, 3]; // les choix de l'indicateur TradingView, de 1R à 3R

/* une règle illisible ou incomplète reprend la valeur de la 3.0 : l'application ne reste jamais sans règle */
function rgClean(v) {
  const o = rgCopy(RG_BASE); if (!v || typeof v !== "object" || Array.isArray(v)) return o;
  const pick = (k, all) => { if (Array.isArray(v[k])) { const l = all.filter((x) => v[k].includes(x)); if (l.length) o[k] = l; } };
  const n = (k, ok) => { const x = Number(v[k]); if (v[k] != null && Number.isFinite(x) && ok(x)) o[k] = x; };
  o.nom = String(v.nom || "").trim().slice(0, 40);
  RG_KEYS.forEach((k) => { if (typeof v[k] === "boolean") o[k] = v[k]; });
  if (!o.h4 && !o.h1) o.h4 = o.h1 = true;
  pick("poi", ["FVG", "OB"]); pick("confs", CONFS); pick("ltf", ["M30", "M15"]);
  n("tp", (x) => RG_TP.includes(x)); n("max", (x) => x > 0 && x <= 5); if (o.max < o.tp) o.max = o.tp;
  n("trades", (x) => Number.isInteger(x) && x >= 1 && x <= 5); n("losses", (x) => Number.isInteger(x) && x >= 1 && x <= 5); if (o.losses > o.trades) o.losses = o.trades;
  n("lot", (x) => x > 0 && x <= 100); n("risk", (x) => x >= 0 && x <= 20);
  for (const k of ["days", "syn"]) if (Array.isArray(v[k])) o[k] = [0, 1, 2, 3, 4, 5, 6].filter((d) => v[k].includes(d));
  if (Array.isArray(v.ses)) { const l = Object.keys(RG_SES).map((id) => v.ses.find((s) => Array.isArray(s) && s[0] === id)).filter((s) => s && s[1] >= 0 && s[2] <= 1440 && s[2] - s[1] >= 60).map((s) => [s[0], +s[1], +s[2]]); if (l.length) o.ses = l.sort((a, b) => a[1] - b[1]); }
  if (Array.isArray(v.mk)) { const l = MARKETS.filter((m) => v.mk.includes(m)); o.mk = l.length && l.length < MARKETS.length ? l : null; }
  if (Array.isArray(v.perso)) o.perso = v.perso.filter((p) => p && p.id && String(p.t || "").trim()).slice(0, 8).map((p) => ({ id: String(p.id), t: String(p.t).trim().slice(0, 140) }));
  return o;
}
const rgGet = () => rgClean(DB.get("regles", null));
/* chaque position garde l'objectif et la limite qu'elle avait à l'entrée, même si je change mes règles ensuite.
   Celles d'avant le 31/12/2026 ne les ont pas notés : c'étaient ceux de mes règles enregistrées, sinon 1,5R et 2R */
const rrOf = (p) => { const v = DB.get("regles", null) || {}, tp = +p.tp || (RG_TP.includes(+v.tp) ? +v.tp : 1.5); return { tp, max: Math.max(tp, +p.max || (p.tp ? 0 : +v.max) || 2) }; };
function rrFor(p, f) {
  if (!p || !p.id) return f();
  const a = PLAN.tp, b = PLAN.max; Object.assign(PLAN, rrOf(p));
  try { return f(); } finally { PLAN.tp = a; PLAN.max = b; }
}
/* tout ce qui lit ou écrit UNE position se fait avec son objectif à elle */
const rrWrap = (f, own) => (...a) => rrFor(own(...a), () => f(...a));
tcEval = rrWrap(tcEval, (l) => l); tcAlert = rrWrap(tcAlert, (l) => l); tcState = rrWrap(tcState, (l) => l); tcTrack = rrWrap(tcTrack, (l) => l); tcPanelHtml = rrWrap(tcPanelHtml, (l) => l);
prEval = rrWrap(prEval, (p) => p); prOpenHtml = rrWrap(prOpenHtml, (p) => p);
svHtml = rrWrap(svHtml, (r) => (svPos(r) || {}).own); posHtml = rrWrap(posHtml, (r) => (posOf(r) || {}).own);
/* avant de changer mes règles : les positions ouvertes notent leur objectif de départ */
function rrKeep() {
  prOpen().filter((p) => !p.max).forEach((p) => prPut({ ...p, ...rrOf(p) }));
  const l = tcGet(); if (l && !l.max) DB.set("live", { ...l, ...rrOf(l), _t: Date.now() });
}
/* la lecture est-elle encore celle de la 3.0 ? Mes chiffres de test ne valent que pour elle, avec un objectif à 1,5R */
const rgBase = () => [...RG_KEYS, "poi", "confs", "ltf"].every((k) => JSON.stringify(RG.now[k]) === JSON.stringify(RG_BASE[k]));
const rgTest = () => rgBase() && PLAN.tp === 1.5;
const rgSame = () => { const { nom, ...a } = RG.now, { nom: x, ...b } = RG_BASE; return JSON.stringify(a) === JSON.stringify(b); };
const rgName = () => RG.now.nom || (rgSame() ? "Juv Stratégie 3.0" : "Ma stratégie");
RG.now = rgCopy(RG_BASE);

const RG_MK = { XAUUSD: "Or" };
/* FVG, order block ou les deux : mon choix du jour passe avant mes règles, et s'efface le lendemain */
const poiKey = (p) => (p.length > 1 ? "both" : p[0]);
// le mot juste dans les textes : « FVG », ou « zone » si je trade aussi les OB
const zMot = () => (poiKey(RULE.poi) === "FVG" ? "FVG" : "zone");
const poiDay = () => { const q = DB.get("poiJour", null); return q && q.d === isoToday() && ["FVG", "OB", "both"].includes(q.v) ? q.v : null; };
const poiNow = () => { const k = poiDay(); return k ? (k === "both" ? ["FVG", "OB"] : [k]) : RG.now.poi; };
function poiSet(k) {
  if (k === poiKey(RULE.poi)) return;
  DB.set("poiJour", k === poiKey(RG.now.poi) ? null : { d: isoToday(), v: k }); rgApply(); poiFresh();
  toast(k === "both" ? "Aujourd'hui : FVG et OB. Je suis celle qui tient." : `Aujourd'hui : ${k === "OB" ? "les OB" : "les FVG"} seulement.`);
  AN.tf = null; render(); anRead(A.market);
}
function poiFresh() { AN.res = {}; HI.res = {}; TR.data = {}; }
/* donne mes règles au reste de l'application. Appelée au démarrage, à l'enregistrement et quand un autre appareil les change */
function rgApply() {
  const v = rgGet(), before = JSON.stringify(RG.now); RG.now = v;
  RG_KEYS.forEach((k) => { RULE[k] = v[k]; }); RULE.confs = v.confs; RULE.ltf = v.ltf; RULE.poi = poiNow();
  if (RK.lot === lotT()) RK.lot = String(v.lot).replace(".", ","); // le lot proposé, sauf si j'en ai déjà écrit un autre
  ["tp", "max", "trades", "losses", "lot", "risk"].forEach((k) => { PLAN[k] = v[k]; });
  SESSIONS.splice(0, SESSIONS.length, ...v.ses.map(([id, a, b]) => ({ id, court: RG_SES[id][0], a, b })));
  SES_TXT = SESSIONS.map((s) => `${s.id} ${sesHours(s)}`).join(", ");
  const on = (m) => !v.mk || v.mk.includes(m), main = MARKETS.filter((m) => !mkOf(m).synth && on(m)), syn = SYNTHS.filter(on);
  MK.forEach((m) => { TRADE_DAYS[m.id] = m.ref || !on(m.id) ? [] : m.synth ? v.syn : v.days; });
  for (let d = 0; d < 7; d++) {
    const l = [...(v.days.includes(d) ? main.map((m) => RG_MK[m] || m) : []), ...(v.syn.includes(d) ? syn : [])];
    if (!l.length) { delete MARCHES[d]; delete MARCHES_COURT[d]; continue; }
    MARCHES[d] = l; MARCHES_COURT[d] = v.mk || (v.days.includes(d) && v.syn.includes(d)) ? (l.length > 5 ? `${l.slice(0, 4).join(" · ")} et ${l.length - 4} autres` : l.join(" · ")) : v.days.includes(d) ? COURT_PLAN : SYN_COURT;
  }
  CHECK.splice(0, CHECK.length, ...rgCheck(v)); ALL_IDS.splice(0, ALL_IDS.length, ...CHECK.flatMap((s) => s.items.map((i) => i.id))); TOTAL = ALL_IDS.length;
  Object.keys(CONF_BTN).forEach((k) => delete CONF_BTN[k]); v.confs.forEach((c) => { CONF_BTN[c] = c; }); CONF_BTN.none = "Aucune confirmation";
  if (before !== JSON.stringify(v)) { AN.res = {}; HI.res = {}; TR.data = {}; if (TN.s) { TN.s = null; TN.on = false; } return true; } // tout se relit avec les nouvelles règles
  return false;
}
/* la checklist, écrite à partir de mes règles */
function rgCheck(v) {
  const z = v.h4 && v.h1 ? "en H4, ou en H1 si le H4 n'en a pas" : v.h4 ? "en H4" : "en H1", l = v.ltf.join(" ou "), two = v.confs.length === 2, i = v.confs[0] === "IFVG";
  return [
    { id: "z", titre: `Ma tendance et ma zone · ${v.day ? "Daily, puis " : ""}${[v.h4 && "H4", v.h1 && "H1"].filter(Boolean).join(" ou ")}`, items: [
      ...(v.day ? [{ id: "b1", t: "Mon biais journalier est clair, et mon trade va dans le même sens", s: "Daily haussier = achats seulement. Daily baissier = ventes seulement. Si le Daily est en alerte, j'attends que la tendance soit confirmée." }] : []),
      { id: "z1", t: `${RULE.poi.length > 1 ? "Ma FVG ou mon OB est identifié" : RULE.poi[0] === "OB" ? "Mon OB est identifié" : "Ma FVG est identifiée"} ${z}`, s: v.day ? "Dans le sens du Daily : zone haussière pour acheter, baissière pour vendre." : "Zone haussière pour acheter, baissière pour vendre." },
      ...(v.fib ? [{ id: "z2", t: "Fibonacci tracé : ma zone est du bon côté", s: "Baissière en premium (au-dessus de 50 %), haussière en discount (sous 50 %). Sinon elle n'est pas valide." }] : []),
      { id: "z3", t: v.clot ? `Le prix est arrivé dans ma zone, et la bougie ${v.h4 && v.h1 ? "H4 (ou H1)" : v.h4 ? "H4" : "H1"} a clôturé sans la casser` : "Le prix est arrivé dans ma zone", s: v.clot ? `Avant cette clôture, je ne trace rien : elle peut encore casser ma zone. Si elle clôture au-delà, mon scénario est invalidé.` : v.ltf.length === 2 ? "Je l'attends en M30, puis en M15 pour plus de détails." : `Je l'attends en ${v.ltf[0]}.` },
    ] },
    { id: "c", titre: `Ma confirmation · ${v.ltf.join(" / ")}`, session: true, modele: true, items: [
      { id: "c1", t: "La prise de liquidité est faite" },
      { id: "c2", t: two ? "La FVG contraire est tracée, ou le breaker s'il n'y a pas de FVG" : i ? "La FVG contraire est tracée" : "Le breaker est tracé" },
      { id: "c3", t: `Une bougie ${l} a CLÔTURÉ au-delà`, s: "Une mèche ou un rejet dans la zone ne compte pas : le prix peut encore aller prendre de la liquidité. Dès la clôture, j'entre, sans attendre de retest." },
    ] },
    ...(v.perso.length ? [{ id: "p", titre: "Mes règles à moi · je les vérifie moi-même", items: v.perso.map((p) => ({ id: "p-" + p.id, t: esc(p.t) })) }] : []),
    { id: "r", titre: "Risque et sortie · déjà décidés", items: [
      { id: "r1", t: `${v.risk ? `Lot calculé : je risque ${String(v.risk).replace(".", ",")} % de mon capital, pas plus` : `Lot ${String(v.lot).replace(".", ",")} vérifié`} · ${rN(v.trades, "trade")} maximum dans la journée, toutes sessions comprises` },
      { id: "r2", t: `Stop loss derrière le dernier swing · objectif ${rT(v.tp)}`, s: `${v.tp > 1 ? "À 1R (TP1), je passe à BE et je laisse le prix aller à l'objectif." : "À 1R, je prends mon gain."}${v.max > v.tp ? ` Jamais plus loin que ${rT(v.max)}.` : ""}` },
      { id: "r3", t: "Trade noté au journal avec capture et résultat en R" },
    ] },
  ];
}

/* ═════════ l'écran « Modifier mes règles » ═════════ */
const RG_DAY = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Jeu"], [5, "Ven"], [6, "Sam"], [0, "Dim"]];
function rgHtml() {
  const v = RG.d, live = prOpen().length > 0 || !!(tcGet() && !tcGet().out);
  const b = (k, val, l, on, off = false) => `<button type="button" data-rg="${k}" data-v="${esc(val)}" aria-pressed="${!!on}" class="${on ? "on" : ""}" ${off ? "disabled" : ""}>${l}</button>`;
  const row = (t, s, h) => `<div class="rg-r"><div><b>${t}</b>${s ? `<small>${s}</small>` : ""}</div><div class="rg-o" role="group" aria-label="${t}">${h}</div></div>`;
  const yn = (k, t, s) => row(t, s, b(k, 1, "Oui", v[k]) + b(k, 0, "Non", !v[k]));
  const one = (k, t, s, L) => row(t, s, L.map(([x, l]) => b(k, x, l, v[k] === x)).join(""));
  const card = (t, h) => `<section class="card rg-c"><h2>${t}</h2>${h}</section>`, ses = (id) => v.ses.find((s) => s[0] === id);
  const hrs = (id, i, val) => `<select data-rgh="${esc(id)}" data-i="${i}" aria-label="${esc(id)}, ${i === 1 ? "début" : "fin"}">${Array.from({ length: 25 }, (_, h) => h).filter((h) => (i === 1 ? h < 24 : h > 0)).map((h) => `<option value="${h * 60}" ${h * 60 === val ? "selected" : ""}>${String(h).padStart(2, "0")} h</option>`).join("")}</select>`;
  const zv = v.h4 && v.h1 ? "both" : v.h4 ? "h4" : "h1", dirty = JSON.stringify(rgClean(v)) !== JSON.stringify(RG.now);
  return `<div class="et-top"><button type="button" class="btn ghost" data-rg="close">← Ma stratégie</button></div>
  ${pageHead("Smart Money Concept", "Mes règles", "L'Analyse, les alertes, la Checklist et les limites du jour suivent ce que je choisis ici.")}
  <section class="card rg-c"><label class="field"><span>Nom de ma stratégie</span><input type="text" id="rgNom" maxlength="40" value="${esc(v.nom)}" placeholder="${rgSame() ? "Juv Stratégie 3.0" : "Ma stratégie"}"></label></section>
  ${card("Mon biais et ma zone", yn("day", "Le Daily donne le sens", "Une zone contraire au Daily n'est pas suivie.")
    + yn("pd", "Haut et bas de la veille (PDH, PDL)", "Si la liquidité du jour est de l'autre côté, j'attends.")
    + row("Ce que je trade", "Je peux aussi changer pour une seule journée, dans l'Analyse.", b("poi", "FVG", "FVG", poiKey(v.poi) === "FVG") + b("poi", "OB", "Order blocks", poiKey(v.poi) === "OB") + b("poi", "both", "Les deux", poiKey(v.poi) === "both"))
    + row("Où je cherche ma zone", "", b("zone", "both", "H4, sinon H1", zv === "both") + b("zone", "h4", "H4 seulement", zv === "h4") + b("zone", "h1", "H1 seulement", zv === "h1"))
    + yn("fib", "Premium et discount", "Vente au-dessus de 50 %, achat en dessous.")
    + yn("clot", "Attendre la clôture sur ma zone", "La bougie H4 (ou H1) qui touche ma zone doit clôturer sans la casser avant que je trace quoi que ce soit."))}
  ${card("Ma confirmation", row("Prise de liquidité", "Toujours demandée.", `<span class="chip">Obligatoire</span>`)
    + row("Ce qui doit casser", "Avec les deux : la FVG contraire d'abord, sinon le breaker.", b("confs", "both", "IFVG ou breaker", v.confs.length === 2) + b("confs", "IFVG", "IFVG seulement", v.confs.length === 1 && v.confs[0] === "IFVG") + b("confs", "Breaker", "Breaker seulement", v.confs.length === 1 && v.confs[0] === "Breaker"))
    + row("Clôture en", "Une mèche ne compte jamais.", b("ltf", "both", "M30 ou M15", v.ltf.length === 2) + b("ltf", "M30", "M30 seulement", v.ltf.length === 1 && v.ltf[0] === "M30") + b("ltf", "M15", "M15 seulement", v.ltf.length === 1 && v.ltf[0] === "M15"))
    + (v.ltf.includes("M15") ? yn("cont", "Continuation", "Après la première entrée, une FVG M15 laissée en route.") : row("Continuation", "Elle se lit en M15 : ajoute le M15 pour l'utiliser.", `<span class="chip dim">Pas possible</span>`)))}
  ${card("Ma sortie et mes limites", row("Stop et BE", "Pas encore réglables.", `<span class="chip">Derrière le dernier swing</span><span class="chip">BE à 1R</span>`)
    + one("tp", "Objectif", live ? "Pour mes prochains trades. Ma position en cours garde son objectif de départ." : "", RG_TP.map((x) => [x, rT(x)]))
    + one("max", "Jamais plus loin que", "", [...new Set([v.tp, 1.5, 2, 2.5, 3, v.max])].filter((x) => x >= v.tp).sort((a, b) => a - b).map((x) => [x, rT(x)]))
    + one("trades", "Trades par jour", "", [1, 2, 3, 4, 5].map((x) => [x, x])) + one("losses", "Pertes qui ferment ma journée", "", [1, 2, 3, 4, 5].filter((x) => x <= v.trades).map((x) => [x, x]))
    + row("Mon lot", v.risk ? "La calculatrice trouve le lot de chaque trade avec mon capital et mon stop." : "Le même lot à chaque trade.", b("lotm", "fix", "Fixe", !v.risk) + b("lotm", "risk", "Selon mon risque", !!v.risk) + (v.risk ? `<input type="text" inputmode="decimal" id="rgRisk" aria-label="Mon risque par trade, en % de mon capital" value="${esc(String(v.risk).replace(".", ","))}"><span>%</span>` : `<input type="text" inputmode="decimal" id="rgLot" aria-label="Mon lot" value="${esc(String(v.lot).replace(".", ","))}">`)))}
  ${card("Quand je trade", `<p class="note">Heure de Toronto. Mes anciens trades sont classés avec ces heures aussi.</p>` + Object.keys(RG_SES).map((id) => { const s = ses(id); return row(id, "", b("ses", id, s ? "Oui" : "Non", s) + (s ? `<span class="rg-h">${hrs(id, 1, s[1])}<i>à</i>${hrs(id, 2, s[2])}</span>` : "")); }).join("")
    + row("Or, BTC, indices, forex", "", RG_DAY.map(([d, l]) => b("days", d, l, v.days.includes(d))).join("")) + row("Synthétiques", "", RG_DAY.map(([d, l]) => b("syn", d, l, v.syn.includes(d))).join(""))
    + row("Mes marchés", "Les autres restent lisibles, mais hors de mon plan.", MARKETS.map((m) => b("mk", m, RG_MK[m] || esc(m), !v.mk || v.mk.includes(m))).join("")))}
  ${card("Mes autres règles", `<p class="note">Une règle que l'application ne sait pas lire. Elle s'ajoute à ma checklist, et c'est moi qui la vérifie.</p>
    ${v.perso.map((p) => `<div class="rg-p"><span>${esc(p.t)}</span><button type="button" class="icon-btn" data-rg="pdel" data-v="${esc(p.id)}" aria-label="Retirer cette règle">✕</button></div>`).join("")}
    ${v.perso.length < 8 ? `<div class="rg-a"><input type="text" id="rgTxt" maxlength="140" aria-label="Ma règle" placeholder="ex. Le DXY va dans le sens inverse de l'or" value="${esc(RG.txt)}"><button type="button" class="btn" data-rg="padd">Ajouter</button></div>` : ""}`)}
  ${JSON.stringify(rgClean({ ...v, nom: "" })) !== JSON.stringify(RG_BASE) ? `<p class="rg-b"><button type="button" class="btn ghost" data-rg="base">Reprendre la Juv Stratégie 3.0</button></p>` : ""}
  <div class="rg-s ${dirty ? "on" : ""}"><button type="button" class="btn red" data-rg="save" ${dirty ? "" : "hidden"}>Enregistrer mes règles</button></div>`;
}
function rgOpen() { RG.d = rgGet(); RG.txt = ""; RG.open = true; render(); window.scrollTo(0, 0); }
/* redessine sans perdre la place ni le bouton touché */
function rgPaint(sel) { const y = window.scrollY; render(); window.scrollTo(0, y); const f = sel && document.querySelector(sel); if (f) f.focus({ preventScroll: true }); }
const rgFlip = (L, x) => (L.includes(x) ? L.filter((y) => y !== x) : [...L, x]);
function rgClick(b) {
  const k = b.dataset.rg, x = b.dataset.v, v = RG.d;
  if (k === "open") return rgOpen();
  if (k === "close") {
    if (JSON.stringify(rgClean(v)) !== JSON.stringify(RG.now) && !confirm("Tes changements ne sont pas enregistrés. Sortir quand même ?")) return;
    RG.open = false; render(); window.scrollTo(0, 0); return;
  }
  if (k === "save") {
    const lot = parseFloat(String(v.lot).replace(",", ".")); if (!(lot > 0 && lot <= 100)) { toast("Écris ton lot, par exemple 0,01."); return; }
    if (Number.isNaN(v.risk) || v.risk > 20) { toast("Écris ton risque par trade, par exemple 1. Le maximum est 20 %."); return; }
    rrKeep(); DB.set("regles", rgClean({ ...v, lot })); rgApply(); CL = loadCL(); RG.open = false; tickClock(); render(); window.scrollTo(0, 0); toast("Tes règles sont enregistrées. L'application les suit."); return;
  }
  if (k === "base") { RG.d = rgCopy(RG_BASE); toast("Règles de la 3.0 remises. Il reste à enregistrer."); return rgPaint(); }
  if (k === "lotm") v.risk = x === "fix" ? 0 : v.risk || 1;
  else if (RG_KEYS.includes(k)) v[k] = x === "1";
  else if (k === "zone") { v.h4 = x !== "h1"; v.h1 = x !== "h4"; }
  else if (k === "poi") v.poi = x === "both" ? ["FVG", "OB"] : [x];
  else if (k === "confs" || k === "ltf") v[k] = x === "both" ? rgCopy(RG_BASE[k]) : [x];
  else if (["tp", "max", "trades", "losses"].includes(k)) { v[k] = +x; if (v.max < v.tp) v.max = v.tp; if (v.losses > v.trades) v.losses = v.trades; }
  else if (k === "ses") { if (v.ses.length === 1 && v.ses[0][0] === x) { toast("Garde au moins une session."); return; } v.ses = v.ses.some((s) => s[0] === x) ? v.ses.filter((s) => s[0] !== x) : [...v.ses, [x, RG_SES[x][1], RG_SES[x][2]]]; }
  else if (k === "days" || k === "syn") v[k] = rgFlip(v[k], +x);
  else if (k === "mk") { const l = rgFlip(v.mk || MARKETS, x); if (!l.length) { toast("Garde au moins un marché."); return; } v.mk = l.length === MARKETS.length ? null : l; }
  else if (k === "padd") { const t = RG.txt.trim(); if (!t) { toast("Écris ta règle d'abord."); return; } v.perso = [...v.perso, { id: uid(), t }]; RG.txt = ""; return rgPaint("#rgTxt"); }
  else if (k === "pdel") v.perso = v.perso.filter((p) => p.id !== x);
  rgPaint(`[data-rg="${k}"][data-v="${CSS.escape(x || "")}"]`);
}
document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("[data-rg]"); if (b && !b.disabled) rgClick(b); });
document.addEventListener("input", (e) => {
  const t = e.target; if (!RG.open || !t.id) return;
  if (t.id === "rgNom") RG.d.nom = t.value; else if (t.id === "rgLot") RG.d.lot = parseFloat(t.value.replace(",", ".")) || 0; else if (t.id === "rgRisk") { const x = parseFloat(t.value.replace(",", ".")); RG.d.risk = x > 0 ? x : NaN; } else if (t.id === "rgTxt") { RG.txt = t.value; return; } else return;
  const s = document.querySelector('[data-rg="save"]'); if (s) { s.hidden = false; s.parentElement.classList.add("on"); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "rgTxt") { e.preventDefault(); rgClick({ dataset: { rg: "padd" } }); } });
document.addEventListener("change", (e) => {
  const t = e.target; if (!RG.open || !t.dataset || !t.dataset.rgh) return;
  const s = RG.d.ses.find((q) => q[0] === t.dataset.rgh), i = +t.dataset.i; s[i] = +t.value;
  if (s[2] - s[1] < 60) { if (i === 1) s[2] = Math.min(1440, s[1] + 60); else s[1] = Math.max(0, s[2] - 60); }
  rgPaint(`[data-rgh="${CSS.escape(t.dataset.rgh)}"][data-i="${i}"]`);
});
