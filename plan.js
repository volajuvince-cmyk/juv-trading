/* Page Stratégie : le plan de Juvince montré étape par étape sur un graphique dessiné (exemple, pas un vrai marché).
   Un achat est la même scène que la vente, retournée. */
"use strict";

const SG = { dir: -1, conf: "IFVG", step: 0, more: false, play: null, v: "close" };
/* bougies [ouverture, haut, bas, clôture] d'une vente */
const SG_D = [[92, 95, 82, 84], [84, 86, 72, 74], [74, 82, 72, 80], [80, 85, 78, 82], [82, 83, 66, 68], [68, 70, 54, 56], [56, 64, 54, 62], [62, 69, 60, 66], [66, 67, 48, 50], [50, 52, 36, 38], [38, 46, 36, 44], [44, 52, 42, 49], [49, 50, 33, 35], [35, 37, 20, 23]];
const SG_H4 = [[70, 78, 66, 76], [76, 86, 74, 84], [84, 92, 82, 88], [88, 90, 76, 78], [78, 83, 58, 60], [60, 66, 50, 52], [52, 59, 38, 40], [40, 51, 28, 30], [30, 39, 14, 18], [18, 30, 16, 28], [28, 42, 26, 40], [40, 50, 29, 46], [46, 60, 41, 58], [58, 71, 49, 68]];
const SG_LTF = {
  IFVG: { C: [[58, 61, 57, 60.5], [60.5, 64, 60, 63.5], [63.5, 67, 62, 66.5], [66.5, 70, 63.5, 69], [69, 69.5, 66, 66.5], [66.5, 67.5, 64.5, 65], [65, 66.5, 64, 66.2], [66.2, 69.8, 66, 69.5], [69.5, 73.5, 68.5, 71], [71, 72.5, 69.8, 70.2], [70.2, 70.8, 64.8, 69], [69, 69.9, 63.8, 64.4], [64.4, 66, 60.5, 61], [61, 62, 54, 55.5], [55.5, 58, 54.5, 57.5], [57.5, 58, 49.2, 50.4]], z: [66.5, 68.5], zi: 6, en: 64.4, sl: 74 },
  Breaker: { C: [[58, 61, 57, 60.5], [60.5, 64, 60, 63.5], [63.5, 69, 62, 68.5], [68.5, 70, 65.5, 66.2], [66.2, 67.8, 65.6, 67.3], [67.3, 67.6, 65, 65.4], [65.4, 68.4, 65.2, 68], [68, 69.8, 67, 69.4], [69.4, 73.5, 68, 71], [71, 72.5, 69.5, 70], [70, 70.6, 64.4, 68], [68, 69.6, 63.6, 64], [64, 65.5, 60, 60.5], [60.5, 61.5, 53.6, 55], [55, 57.5, 54, 57], [57, 57.6, 48.4, 49.5]], z: [65, 67.6], zi: 5, en: 64, sl: 74 },
};
/* titre, phrase du moment ; b = achat, k = breaker */
const SG_STEPS = [
  ["Mon biais journalier", (b) => `Je commence par le <b>Daily</b>. Il ${b ? "monte, avec des creux de plus en plus hauts : je cherche seulement des <b>achats</b>" : "descend, avec des sommets de plus en plus bas : je cherche seulement des <b>ventes</b>"}. Si une bougie Daily clôture ${b ? "sous le dernier creux" : "au-dessus du dernier sommet"}, c'est une <b>alerte</b> : j'attends. Le changement est confirmé après un repli et un nouveau BOS. Je regarde aussi la veille : si son ${b ? "bas (PDL)" : "haut (PDH)"} est pris en mèche et que le Daily clôture à l'intérieur, la liquidité à viser est le <b>${b ? "PDH" : "PDL"}</b>.`],
  ["Ma FVG", (b) => `Je cherche une FVG <b>${b ? "haussière" : "baissière"}</b> en H4, <b>dans le sens du Daily</b>. Si le H4 n'en a pas de valable, je regarde en H1. Une FVG ${b ? "baissière" : "haussière"} serait contre la tendance : je la laisse. Je peux aussi choisir de trader les <b>order blocks (OB)</b>, ou les deux.`],
  ["Fibonacci", (b) => `Je le trace sur le mouvement en cours. Ma FVG doit être en <b>${b ? "discount, sous 50 %" : "premium, au-dessus de 50 %"}</b>. Sinon elle n'est pas valide : je passe.`],
  ["Le prix arrive", () => "J'attends que le prix revienne dans ma FVG, puis que la bougie H4 qui la touche <b>clôture sans la casser</b>. Si elle clôture au-delà, la FVG devient une IFVG : scénario invalidé. Ensuite, je suis le prix en <b>M30</b> pour avoir moins de bruit, puis en <b>M15</b> pour les détails."],
  ["Prise de liquidité", (b) => `Le prix va chercher les stops ${b ? "sous le dernier creux" : "au-dessus du dernier sommet"}. Si le prix en a déjà laissé un dans ma zone, c'est celui-là qu'il doit prendre. Si c'est aussi le ${b ? "bas de la veille (PDL)" : "haut de la veille (PDH)"}, l'application me l'écrit. <b>Je n'entre pas encore.</b>`],
  ["FVG contraire ou breaker", (b, k) => (k ? `Le mouvement n'a pas laissé de FVG : je trace le <b>breaker</b>, le bloc de bougies juste avant l'impulsion.` : `Je trace la FVG <b>${b ? "baissière" : "haussière"}</b> laissée par le mouvement qui a pris la liquidité. S'il n'y en a pas, je prends le breaker.`)],
  ["La clôture", (b, k) => `Une bougie M30 ou M15 <b>clôture ${b ? "au-dessus" : "en dessous"}</b> : ${k ? "le breaker est cassé" : "la FVG devient une IFVG"}, j'entre sans attendre de retest. La mèche d'avant ne comptait pas.`],
  ["Je gère", (b) => `Stop ${b ? "sous le dernier creux" : "au-dessus du dernier sommet"}. ${beOn() ? "À <b>1R</b>, je passe à BE. " : ""}Objectif <b>${rT(PLAN.tp)}</b>${maxOn() ? `, jamais plus loin que ${rT(PLAN.max)}` : ""}. <b>Continuation</b> : tant que ${b ? "la buy-side" : "la sell-side"} n'est pas prise, le prix peut revenir dans une FVG M15 laissée en route. Si elle tient en clôture, j'attends encore la liquidité et la cassure.`],
];

/* la même étape en une phrase ; le texte complet s'ouvre avec « Tout lire » */
const SG_C = [
  (b) => `Le Daily ${b ? "monte : je cherche seulement des <b>achats</b>" : "descend : je cherche seulement des <b>ventes</b>"}.`,
  (b) => `Une FVG <b>${b ? "haussière" : "baissière"}</b> en H4, dans le sens du Daily. Sinon, en H1.`,
  (b) => `Ma FVG doit être en <b>${b ? "discount, sous 50 %" : "premium, au-dessus de 50 %"}</b>. Sinon, je passe.`,
  () => "Le prix revient dans ma FVG. La bougie H4 doit <b>clôturer sans la casser</b>.",
  (b) => `Le prix prend les stops ${b ? "sous le dernier creux" : "au-dessus du dernier sommet"}. <b>Je n'entre pas encore.</b>`,
  (b, k) => (k ? "Le mouvement n'a pas laissé de FVG : je trace le <b>breaker</b>." : `Je trace la FVG <b>${b ? "baissière" : "haussière"}</b> laissée par ce mouvement.`),
  (b) => `Une bougie M30 ou M15 <b>clôture ${b ? "au-dessus" : "en dessous"}</b> : j'entre.`,
  () => `${beOn() ? "À <b>1R</b>, je passe à BE. " : ""}Objectif <b>${rT(PLAN.tp)}</b>.`,
];

function sgChart() {
  const small = window.innerWidth < 700, W = small ? 350 : 660, H = small ? 290 : 400, n = SG.step - 1, d1 = n < 0, h4 = n < 3, buy = SG.dir === 1, T = SG_LTF[SG.conf];
  const all = d1 ? SG_D : h4 ? SG_H4 : T.C, shown = d1 ? all.length : h4 ? (n < 2 ? 9 : 14) : n < 5 ? 10 : n < 6 ? 12 : 16;
  const R = T.sl - T.en, tp1 = T.en - R, tp = T.en - PLAN.tp * R, lo = h4 ? 8 : tp - 2.5, hi = h4 ? 98 : 78;
  const pad = 14, axis = small ? 8 : 20, step = (W - pad - axis) / (all.length + (h4 ? 1 : 0.5)), X = (i) => pad + step * (i + 0.5);
  const Y = (v) => { const p = (hi - v) / (hi - lo); return 12 + (buy ? 1 - p : p) * (H - 24); };
  const up = "var(--ok)", dn = "var(--red2)", zc = buy ? up : dn, fs = small ? 12 : 13;
  const box = (a, b, x0, x1, c, o = 0.2, cls = "") => `<rect class="${cls}" x="${x0}" y="${Math.min(Y(a), Y(b))}" width="${x1 - x0}" height="${Math.abs(Y(a) - Y(b))}" fill="${c}" fill-opacity="${o}" stroke="${c}" stroke-opacity=".7"/>`;
  const line = (v, x0, x1, c, dash = "", cls = "") => `<line class="${cls}" x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c}" stroke-width="1.6" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`;
  const tag = (s, x, v, c, o = {}) => { const w = s.length * fs * 0.56 + 12, x0 = Math.max(2, Math.min(W - w - 2, o.end ? x - w : o.mid ? x - w / 2 : x)), y = Y(v) + (o.dy || 0) * (o.flip && buy ? -1 : 1); return `<g class="${o.cls || ""}"><rect x="${x0}" y="${y - 10}" width="${w}" height="20" rx="5" fill="#0a0a0c" fill-opacity=".9"/><text text-anchor="middle" x="${x0 + w / 2}" y="${y + 4.5}" fill="${c}" font-size="${fs}" font-weight="700">${s}</text></g>`; };
  const candles = all.slice(0, shown).map(([o, h, l, c], i) => {
    const bull = c > o !== buy, col = bull ? "#26a69a" : "#ef5350", w = step * 0.62, a = Math.min(Y(o), Y(c)), nw = i >= sgPrev(n);
    return `<g class="${nw ? "sg-new" : ""}" style="${nw ? `animation-delay:${(i - sgPrev(n)) * 45}ms` : ""}"><line x1="${X(i)}" x2="${X(i)}" y1="${Y(h)}" y2="${Y(l)}" stroke="${col}" stroke-width="1.6"/><rect x="${X(i) - w / 2}" y="${a}" width="${w}" height="${Math.max(2, Math.abs(Y(o) - Y(c)))}" rx="1.5" fill="${col}"/></g>`;
  }).join("");
  let bg = "", fg = "";
  if (d1) {
    [[3, 85], [7, 69]].forEach(([i, v]) => { fg += line(v, X(i) - step, X(i) + step * 1.6, "var(--txt3)", "4 4", "sg-in"); });
    fg += line(52, X(11) - step, W, zc, "", "sg-in") + tag(small ? "Niveau à tenir" : buy ? "Dernier creux : le biais tient au-dessus" : "Dernier sommet : le biais tient en dessous", W - 6, 52, zc, { end: 1, dy: -16, flip: 1, cls: "sg-in" });
    fg += tag(buy ? "J'achète seulement" : "Je vends seulement", X(0), 26, "#fff", { cls: "sg-in" });
  } else if (h4) {
    if (n === 1) { const mid = buy ? "discount" : "premium"; bg += `<rect class="sg-in" x="0" width="${W}" y="${Math.min(Y(92), Y(53))}" height="${Math.abs(Y(92) - Y(53))}" fill="#fff" fill-opacity=".045"/>`; fg += line(92, X(2), W, "var(--txt3)", "4 4", "sg-in") + line(14, X(2), W, "var(--txt3)", "4 4", "sg-in") + tag(buy ? "Discount : j'achète" : "Premium : je vends", W - 6, 85, "#fff", { end: 1, cls: "sg-in " + mid }) + tag(buy ? "Premium" : "Discount", W - 6, 30, "var(--txt3)", { end: 1, cls: "sg-in" }); }
    if (n >= 1) fg += line(53, X(2), W, "#fff", "", "sg-in") + tag("50 %", W - 6, 53, "#fff", { end: 1, cls: "sg-in" });
    bg += box(66, 76, X(3), W + 2, zc, 0.24, n ? "" : "sg-in");
    fg += tag(`Ma FVG ${buy ? "haussière" : "baissière"} H4`, n === 2 ? X(5) + 8 : W - 6, 71, zc, { end: n !== 2 });
    if (n === 2) fg += `<circle class="sg-pulse" cx="${X(13)}" cy="${Y(71)}" r="9" fill="none" stroke="#fff" stroke-width="2"/>`;
  } else {
    bg += `<rect x="0" width="${W}" y="${Math.min(Y(76), Y(66))}" height="${Math.abs(Y(76) - Y(66))}" fill="${zc}" fill-opacity=".09"/>`;
    fg += tag(small ? "Ma FVG" : "Ma FVG H4 ou H1", 8, 75, zc, { dy: 6, flip: 1 });
    fg += line(70, X(3), X(8), "#fff", "", n === 3 ? "sg-in" : "") + (n === 6 ? "" : tag("Liquidité prise", X(8), 73.5, "#fff", { mid: 1, dy: -14, flip: 1, cls: n === 3 ? "sg-in" : "" }));
    if (n >= 4) { bg += box(T.z[0], T.z[1], X(T.zi) - step / 2, n >= 5 ? X(11) + step / 2 : W, "var(--warn)", 0.26, n === 4 ? "sg-in" : ""); if (n < 6) fg += tag(SG.conf === "Breaker" ? "Breaker" : "FVG contraire", n === 4 ? W - 6 : X(11) + step * 0.7, (T.z[0] + T.z[1]) / 2, "var(--warn)", { end: n === 4, cls: n === 4 ? "sg-in" : "" }); }
    if (n === 5) fg += tag("Mèche : non", X(10) - step * 0.4, T.C[10][2], "var(--txt2)", { end: 1, dy: 14, flip: 1, cls: "sg-in" }) + tag("Clôture : j'entre", X(11) + step * 0.6, T.C[11][3], "#fff", { dy: 12, flip: 1, cls: "sg-in" }) + `<circle class="sg-pulse" cx="${X(11)}" cy="${Y(T.C[11][3])}" r="7" fill="none" stroke="#fff" stroke-width="2"/>`;
    if (n === 6) {
      const a = X(12) - step / 2; bg += box(T.sl, T.en, a, W - 4, dn, 0.2, "sg-in") + box(T.en, tp, a, W - 4, up, 0.16, "sg-in") + line(tp1, a, W - 4, up, "5 4", "sg-in");
      fg += [["Stop", T.sl, dn, 0], ["Entrée", T.en, "#fff", 0], ...(beOn() ? [["1R : BE", tp1, up, 0]] : []), [`Objectif ${rT(PLAN.tp)}`, tp, up, 0]].map(([s, v, c]) => tag(s, a - 4, v, c, { end: 1, cls: "sg-in" })).join("");
    }
  }
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Exemple dessiné, étape ${SG.step + 1} : ${SG_STEPS[SG.step][0]}">${bg}${candles}${fg}</svg><span class="sg-tf">${d1 ? "Daily" : h4 ? "H4" : "M30 · M15"}</span>`;
}
/* première bougie nouvelle à cette étape */
const sgPrev = (n) => n < 0 ? 0 : [0, 9, 9, 0, 10, 10, 12][n];

function sgHero() {
  const buy = SG.dir === 1, n = SG.step, [t, d] = SG_STEPS[n], seg = (k, v, l, on) => `<button type="button" data-sg="${k}" data-v="${v}" class="${on ? "on" : ""}" aria-pressed="${on}">${l}</button>`;
  return `<ol class="sg-r">${SG_STEPS.map(([s], i) => `<li class="${i < n ? "ok" : i === n ? "cur" : ""}"><button type="button" data-sg="step" data-v="${i}" ${i === n ? 'aria-current="step"' : ""} aria-label="Étape ${i + 1} : ${s}"><i>${i < n ? "✓" : i + 1}</i><b>${s}</b></button></li>`).join("")}</ol>
    <div class="sg-g"><div class="sg-c">${sgChart()}</div>
      <div class="sg-side"><div class="sg-top"><div class="seg" role="group" aria-label="Sens">${seg("dir", -1, "Je vends", !buy)}${seg("dir", 1, "J'achète", buy)}</div><div class="seg" role="group" aria-label="Confirmation">${seg("conf", "IFVG", "IFVG", SG.conf === "IFVG")}${seg("conf", "Breaker", "Breaker", SG.conf === "Breaker")}</div></div>
        <div class="sg-cap" aria-live="${SG.play ? "off" : "polite"}"><small>Étape ${n + 1} sur 8</small><strong>${t}</strong><p>${SG_C[n](buy, SG.conf === "Breaker")}</p>
          <details ${SG.more ? "open" : ""}><summary>Tout lire</summary><p>${d(buy, SG.conf === "Breaker")}</p></details></div>
        <div class="actions"><button type="button" class="btn ghost sg-b" data-sg="step" data-v="${n - 1}" ${n ? "" : "disabled"} aria-label="Étape précédente">←</button>${n < 7 ? `<button type="button" class="btn red" data-sg="step" data-v="${n + 1}">Étape suivante</button>` : `<a class="btn red" href="#analyse">Voir le marché</a>`}<button type="button" class="btn ghost sg-pl" data-sgp aria-pressed="${!!SG.play}">${SG.play ? "Pause" : `${svg("play")}<span>${n === 7 ? "Revoir" : "Lecture"}</span>`}</button></div></div></div>`;
}
/* lecture : la séquence se déroule toute seule, une étape toutes les 3,6 secondes */
function sgStop() { clearInterval(SG.play); SG.play = null; }
function sgPlay() {
  if (SG.play) { sgStop(); return; }
  if (SG.step === 7) SG.step = 0;
  SG.play = setInterval(() => { const b = document.getElementById("sgHero"); if (!b) { sgStop(); return; } SG.step++; if (SG.step >= 7) { SG.step = 7; sgStop(); } b.innerHTML = sgHero(); }, 3600);
}
/* mèche ou clôture : la règle qui décide */
function sgWick(ok) {
  const y = ok ? 74 : 40, c = "#ef5350";
  return `<svg viewBox="0 0 240 110" aria-hidden="true"><rect x="0" y="42" width="240" height="20" fill="var(--warn)" fill-opacity=".24"/><line x1="0" x2="240" y1="62" y2="62" stroke="var(--warn)" stroke-width="1.5"/>
    <line x1="120" x2="120" y1="10" y2="${ok ? 88 : 90}" stroke="${c}" stroke-width="2.5"/><rect x="108" y="18" width="24" height="${y - 18}" rx="2" fill="${c}"/></svg>`;
}
const sgDet = (t, pts) => `<details class="card"><summary>${t}</summary><ul class="clean">${pts.map((p) => `<li>${p}</li>`).join("")}</ul></details>`;

function pageStrategie() {
  if (RG.open) return rgHtml();
  const v = RG.now;
  return `
  ${pageHead(esc(rgName().toUpperCase()), "Ma stratégie", v.day ? "Dans le sens du Daily : une zone, une confirmation." : "Une zone, une confirmation.", `<div class="actions"><button type="button" class="btn red" data-rg="open">Modifier mes règles</button><a class="btn" href="#checklist">Ma checklist</a></div>`)}
  <section class="card sg" id="sgHero">${sgHero()}</section>
  ${rgBase() ? "" : `<p class="note sg-dif">Ce dessin montre la séquence complète de la Juv Stratégie 3.0. L'Analyse suit tes règles à toi, juste en dessous.</p>`}

  <ol class="sg-f">${[[v.day ? "Daily" : "—", v.day ? "mon biais" : "pas de biais demandé", "analyse"], v.h4 ? ["H4", v.h1 ? "ma zone, sinon H1" : "ma zone", "strat"] : ["H1", "ma zone", "strat"], [v.ltf.join(" · "), v.confs.length === 2 ? "ma confirmation" : `ma confirmation, ${v.confs[0]}`, "check"], [rT(v.tp), v.tp > 1 ? "objectif, BE à 1R" : "objectif", "stats"], [v.trades, `trade${v.trades > 1 ? "s" : ""} par jour, ${lotP()}`, "calc"]].map(([a, b, i]) => `<li>${svg(i)}<b>${a}</b><small>${b}</small></li>`).join("")}</ol>

  <div class="cvt c4" role="tablist" aria-label="Ma stratégie en détail">${[["close", "La clôture"], ["non", "Je passe si"], ["jours", "Mes jours"], ["mots", "Comprendre"]].map(([k, l]) => `<button type="button" role="tab" data-sgv="${k}" class="${SG.v === k ? "on" : ""}" aria-selected="${SG.v === k}">${l}</button>`).join("")}</div>
  <div class="cv-in" id="sgV">${sgView()}</div>`;
}
/* sous le dessin : un sujet à la fois */
function sgView() {
  const v = RG.now, on = (m) => !v.mk || v.mk.includes(m), nm = (L) => L.filter(on), t = torontoNow();
  if (SG.v === "close") return `<section class="card"><div class="sg-w">
      <figure class="ko">${sgWick(false)}<figcaption><b>Mèche : non</b>La bougie ferme dedans. J'attends.</figcaption></figure>
      <figure class="ok">${sgWick(true)}<figcaption><b>Clôture : j'entre</b>La bougie ${ltfT()} ferme au-delà.</figcaption></figure></div></section>`;
  if (SG.v === "non") {
    const L = [...(v.day ? [["analyse", "Contre mon Daily", "Mon biais journalier dit l'inverse."]] : []), ...(v.fib ? [["strat", "Mauvais côté du 50 %", `Ma ${zMot()} n'est pas valable.`]] : []), ["check", "Pas de clôture", "Aucune bougie n'a clôturé au-delà."], ["wait", "Hors session", SES_TXT + "."], ["cal", "Jour à éviter", "Férié américain, séance courte, fêtes."], ["stop", "Journée fermée", `J'ai déjà ${rN(v.trades, "trade")} ou ${rN(v.losses, "perte")}.`], ...v.perso.map((p) => ["warn", "Ma règle manque", esc(p.t)])];
    return `<ul class="sg-x">${L.map(([i, a, b]) => `<li class="card"><i>${svg(i)}</i><b>${a}</b><p>${b}</p></li>`).join("")}</ul>`;
  }
  if (SG.v === "jours") {
    const day = (d) => `<div class="day ${MARCHES[d] ? "on" : ""} ${d === t.wd ? "today" : ""}"><b>${JOURS[d].slice(0, 3)}</b><span class="m">${MARCHES[d] && !v.days.includes(d) ? "Synthét." : MARCHES[d] ? "Je trade" : d === 0 ? "Prépa" : "Repos"}</span></div>`;
    const grp = (T, L) => (L.length ? `<div><h3>${T}</h3><div class="sg-ms">${L.map((m) => `<span>${viBadge(m)}${esc(RG_MK[m] || m)}</span>`).join("")}</div></div>` : "");
    return `${timeline()}<section class="card sg-j"><div class="week">${[1, 2, 3, 4, 5, 6, 0].map(day).join("")}</div>${grp("Mes priorités", nm(["XAUUSD", "BTC", "NASDAQ"]))}${grp("Ensuite", nm(["EURUSD", "GBPUSD", "AUDCAD", "US30"]))}${v.syn.length ? grp(v.syn.map((d) => JOURS[d]).join(", "), nm(SYNTHS)) : ""}</section>`;
  }
  return `<div class="grid calt">${sgDet("IFVG et breaker, c'est quoi ?", ["<b>IFVG :</b> une FVG contraire à mon trade qui se fait casser en clôture. Pour vendre, c'est la FVG haussière laissée par la montée qui a pris la liquidité. Pour acheter, l'inverse.", "<b>Breaker :</b> quand il n'y a pas de FVG, le bloc de bougies juste avant l'impulsion. J'attends aussi sa cassure en clôture."])}
    ${sgDet("FVG ou order block ?", ["<b>FVG :</b> le vide laissé par une impulsion. Si une bougie de son unité clôture au-delà, elle devient une IFVG et le scénario est invalidé.", "<b>Order block (OB) :</b> la dernière bougie contraire juste avant une impulsion qui a laissé une FVG et fait un BOS. Il est souvent plus loin que la FVG : quand elle casse, le prix peut aller le chercher.", "<b>Les deux :</b> je suis la zone qui tient. Dans l'Analyse, je peux choisir pour une seule journée."])}
    ${sgDet("Comment lire mon biais journalier ?", ["<b>Haussier :</b> le Daily fait des sommets et des creux de plus en plus hauts. Je cherche seulement des achats.", "<b>Baissier :</b> des sommets et des creux de plus en plus bas. Je cherche seulement des ventes.", "<b>Alerte :</b> une bougie Daily <b>clôture</b> au-delà du dernier creux ou du dernier sommet. La tendance peut changer : je n'entre pas. Une mèche ne suffit pas.", "<b>Changement confirmé :</b> après la cassure, le prix fait un repli, puis un nouveau BOS dans l'autre sens. Pour une hausse : un creux plus haut, puis un sommet plus haut.", "Si ma FVG H4 dit l'inverse du Daily, c'est souvent un simple repli : je le laisse passer."])}
    ${sgDet("Ma discipline", ["Mécanique et répétable, tous les jours. Le but n'est pas de toujours gagner : c'est de mettre les probabilités de mon côté.", `Pas de ${zMot()} valable = marché pas négociable ce jour-là.`, `${v.trades === 2 && v.losses === 2 ? "Après <b>1 perte</b>, il reste 1 trade. " : ""}<b>${rN(v.losses, "perte")}</b> = journée fermée, pas de revanche.`, "Pas de signaux, pas de groupes de signaux."])}
    ${sgDet("Le DXY, ma boussole", ["Je ne le trade pas.", "S'il baisse, l'or et le forex contre dollar montent en général, et l'inverse."])}</div>`;
}
PAGES.strategie = pageStrategie;
BINDS.strategie = (view) => {
  const box = view.querySelector("#sgHero"); if (!box) return;
  sgStop();
  box.addEventListener("toggle", (e) => { if (e.target.isConnected && e.target.closest(".sg-cap")) SG.more = e.target.open; }, true);
  view.querySelectorAll("[data-sgv]").forEach((b) => b.addEventListener("click", () => {
    SG.v = b.dataset.sgv; view.querySelectorAll("[data-sgv]").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-selected", on); });
    view.querySelector("#sgV").innerHTML = sgView(); updateTimeline();
  }));
  box.addEventListener("click", (e) => {
    if (e.target.closest("[data-sgp]")) { sgPlay(); box.innerHTML = sgHero(); box.querySelector("[data-sgp]").focus({ preventScroll: true }); return; }
    const b = e.target.closest("[data-sg]"); if (!b || b.disabled) return;
    sgStop();
    const k = b.dataset.sg, side = b.closest(".actions") ? ".actions" : null;
    SG[k] = k === "conf" ? b.dataset.v : +b.dataset.v;
    if (k === "conf" && SG.step < 5) SG.step = 5; // montrer tout de suite la différence
    box.innerHTML = sgHero();
    const f = box.querySelector(side ? ".actions .btn.red" : `[data-sg="${k}"][data-v="${b.dataset.v}"]`); if (f) f.focus({ preventScroll: true });
  });
};
window.matchMedia("(max-width: 699px)").addEventListener("change", () => { const b = document.getElementById("sgHero"); if (b) b.innerHTML = sgHero(); });
