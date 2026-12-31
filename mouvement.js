/* « Ce qui se passe » : quand le prix bouge brutalement, ou qu'il est dans ma zone, l'Analyse explique ce que les bougies montrent,
   ce que ça change pour mon scénario et ce que j'attends. La cause n'est jamais inventée : si elle n'est pas connue, la page le dit. */
"use strict";

const MV_K = 1.5; // brutal : au moins 1,5 fois la taille habituelle d'une bougie H4, en 4 heures au plus
/* le plus grand mouvement des dernières heures. d = 1 hausse, -1 baisse ; x = sa taille en bougies H4 habituelles ; back = la part déjà rendue */
function mvMove(M15, H4, px, now, tick) {
  const L = H4.slice(-43, -1).map((b) => b.h - b.l).sort((a, b) => a - b), usual = L[Math.floor(L.length / 2)];
  if (!usual || M15.length < 40) return null;
  const last = M15[M15.length - 1], B = [...M15.slice(-24), { t: Math.min(now, last.t + TF_MS.M15), o: last.c, h: Math.max(px, last.c, tick ? tick.h : -Infinity), l: Math.min(px, last.c, tick ? tick.l : Infinity), c: px }], n = B.length;
  let best = null;
  const end = (i) => Math.min(now, B[i].t + TF_MS.M15);
  for (const d of [1, -1]) {
    const top = (b) => (d === 1 ? b.h : -b.l), low = (b) => (d === 1 ? b.l : -b.h);
    for (let e = n - 1; e >= 1 && now - end(e) <= 2 * 3600000; e--) for (let s = e; s >= 0 && end(e) - B[s].t <= 4 * 3600000; s--) { // récent, et jamais à cheval sur une fermeture du marché
      if (s === e && (B[e].c - B[e].o) * d <= 0) continue; // une seule bougie : elle doit aller dans ce sens
      const v = top(B[e]) - low(B[s]); if (!best || v > best.v + 1e-9) best = { d, v, s, e };
    }
  }
  if (!best || best.v <= 0) return null;
  const { d, v, s, e } = best, from = d === 1 ? B[s].l : B[s].h, to = d === 1 ? B[e].h : B[e].l;
  return { d, from, to, t0: B[s].t, t1: Math.min(now, B[e].t + TF_MS.M15), x: v / usual, brut: v / usual >= MV_K, pc: (v / from) * 100, back: Math.max(0, Math.min(1, ((to - px) * d) / v)) };
}
/* les liquidités prises par ce mouvement : haut ou bas de la veille, puis sommets ou creux H4 et H1 encore intacts au départ */
function mvTaken(r, g) {
  const hit = (p) => (p - g.from) * g.d > 0 && (g.to - p) * g.d >= 0, out = [];
  if (r.pd && g.t0 >= r.pd.t0) { const p = g.d === 1 ? r.pd.hi : r.pd.lo; if (hit(p) && !r.data.M15.some((b) => b.t >= r.pd.t0 && b.t < g.t0 && (g.d === 1 ? b.h >= p : b.l <= p))) out.push({ p, n: pdN(g.d) }); }
  const S = posLiqs(r, g.d, g.from, g.t0).filter((q) => hit(q.p) && !out.some((o) => o.p === q.p));
  S.sort((a, b) => (a.tf === b.tf ? (b.p - a.p) * g.d : a.tf === "H4" ? -1 : 1)).forEach((q) => { if (!out.some((o) => o.p === q.p)) out.push({ p: q.p, n: `${g.d === 1 ? "sommet" : "creux"} ${q.tf}` }); });
  return out;
}
/* une annonce de mon calendrier, de 30 minutes avant à 30 minutes après le départ du mouvement ou pendant lui */
function mvNews(m, g) {
  const cur = mkOf(m).cur || ["USD"], ev = typeof getEvents === "function" ? getEvents() : [];
  return ev.filter((e) => e.date && e.time && cur.includes(e.cur || "USD")).map((e) => ({ e, t: +torontoUTC(e.date, e.time) })).filter((q) => q.t >= g.t0 - 1800000 && q.t <= Math.max(g.t0 + 1800000, g.t1)).map((q) => q.e);
}
/* si ma zone casse, y en a-t-il une autre plus loin, dans le même sens ? Je regarde aussi les OB (ou les FVG) que je ne suis pas aujourd'hui */
function mvNext(r) {
  const z = r.zone, d = z.dir, beyond = (o) => o.dir === d && zKey(o) !== zKey(z) && (d === -1 ? o.top > z.top : o.bot < z.bot) && (d === -1 ? r.px <= o.top : r.px >= o.bot), H = r.data[z.tf];
  const mine = r.others.map((o) => o.z).filter((o) => o.tf === z.tf && beyond(o)), miss = ["FVG", "OB"].filter((k) => !RULE.poi.includes(k));
  const near = (L) => L.sort((a, b) => (d === -1 ? a.bot - b.bot : b.top - a.top))[0];
  const a = near(mine); if (a) return { z: a, mine: true };
  const q = miss.length ? near(fibZone(H, z.tf, r.px, r.bias, miss).all.filter(beyond)) : null;
  return q ? { z: q, mine: false } : null;
}
const mvHm = (t) => anHm(t).replace(/\s/g, "\u00a0");
const mvDur = (ms) => { const q = Math.max(15, Math.round(ms / 900000) * 15), h = Math.floor(q / 60), k = q % 60; return h ? `${h} h${k ? ` ${String(k).padStart(2, "0")}` : ""}` : `${k} min`; };

/* tout ce que la carte dit, en données : rien à dire = null */
function mvRead(r, m) {
  if (!r || !r.live || !r.data.H4 || r.data.H4.length < 45) return null;
  const now = +(r.seen || r.at), g = mvMove(r.data.M15, r.data.H4, r.px, now, r.tick); if (!g) return null;
  const f = anF(r), z = r.against ? null : r.zone, x = r.x, up = g.d === 1, sell = z && z.dir === -1, buy = !sell;
  const over = !!z && (buy ? r.px < z.bot : r.px > z.top), inz = !!z && r.px <= z.top && r.px >= z.bot, gate = z ? x.gate || (over || inz ? closeOf(r.data[z.tf], z.tf, now) : null) : null;
  const live = z && x.n < 4 && !r.cont && (over || (inz && (x.gate || x.n === 0)));
  if (!g.brut && !live) return null;
  const see = [], why = [], then = [], wait = [], Z = z && zK(z, "ma FVG", "mon OB"), zt = z && `${f(z.bot)} – ${f(z.top)}`, el = z && zK(z, "elle", "il");
  // 1 · ce que les bougies montrent
  see.push(`Le prix est ${up ? "monté" : "descendu"} de ${f(g.from)} à ${f(g.to)}, entre ${mvHm(g.t0)} et ${mvHm(g.t1)}. C'est ${fmtNum(g.x, 1)} fois une bougie H4 habituelle.`);
  if (g.back >= 0.3) see.push(`Il a déjà rendu ${Math.round(g.back * 100)} % de ce mouvement.`);
  const tk = mvTaken(r, g);
  if (tk.length) see.push(`Il a pris de la liquidité : ${tk.slice(0, 3).map((q) => `${q.n} ${f(q.p)}`).join(", ")}${tk.length > 3 ? `, et ${tk.length - 3} autre${tk.length > 4 ? "s" : ""}` : ""}.`);
  const into = z && g.d !== z.dir, hitZ = into && (up ? g.to >= z.bot : g.to <= z.top);
  if (over) see.push(`Il a traversé ${Z} ${z.tf} ${zt}. Il est maintenant ${buy ? "en dessous" : "au-dessus"}.`);
  else if (inz) see.push(`Il est dans ${Z} ${z.tf} ${zt}.`);
  else if (hitZ) see.push(`Il a touché ${Z} ${z.tf} ${zt}, puis il en est ressorti.`);
  // 2 · pourquoi : seulement ce qui est connu
  if (g.brut) {
    const N = mvNews(m, g);
    why.push(N.length ? `Annonce à cette heure-là : ${N.slice(0, 2).map((e) => `${esc(e.title)} (${esc(e.time)})`).join(", ")}. Elle peut avoir déclenché le mouvement.` : mkOf(m).synth ? "C'est un indice synthétique : aucune annonce ne l'explique. Son prix est généré par Deriv." : "Je ne connais pas la cause. Aucune annonce de mon calendrier ne tombe à cette heure-là.");
    if (tk.length && !mkOf(m).synth) why.push(`Une explication possible : ${up ? "au-dessus d'un sommet, il y a les stops des vendeurs et des ordres d'achat" : "sous un creux, il y a les stops des acheteurs et des ordres de vente"}. Quand le prix les touche, il peut accélérer.`);
    const thin = !mkOf(m).synth && r.dq.reasons.find((q) => q.k === "bad"); if (thin) why.push(`${esc(thin.s || thin.t)} : il y a moins de monde sur le marché, un mouvement peut être plus brusque.`);
  }
  // 3 · ce que ça change pour moi · 4 · ce que j'attends
  let t, s;
  const conf = `Une clôture ${ltfT()} au-delà ${RULE.confs.length === 2 ? "de la FVG contraire ou du breaker" : RULE.confs[0] === "IFVG" ? "de la FVG contraire" : "du breaker"}`, side = buy ? "sous" : "au-dessus de", far = z && f(buy ? z.bot : z.top);
  const name = g.brut ? `${up ? "Hausse" : "Baisse"} brutale : ${fmtNum(g.pc, 1)} % en ${mvDur(g.t1 - g.t0)}` : over ? `Le prix traverse ${Z}` : `Le prix teste ${Z}`;
  t = name;
  if (!z) {
    s = r.lost ? "Mon scénario est invalidé. Ce mouvement n'est pas mon trade." : "Je n'ai pas de zone valable. Ce mouvement n'est pas mon trade.";
    if (r.lost) then.push(["ko", "Ce qui a changé", lostSay(r)]);
    if (r.rv) { then.push(["", "Où le prix peut aller", rvSay(r)]); if (r.rv.left.length) wait.push(`La prise des ${rvN(r)} qui restent`); }
    wait.push("Une nouvelle zone valable dans le sens du Daily");
  } else if (live) {
    const nx = mvNext(r), h = mvHm(gate);
    s = `La vitesse ne dit pas si ${Z} va tenir. C'est la clôture ${z.tf} de ${h} qui décide.`;
    then.push(["ok", `Si la bougie ${z.tf} clôture ${buy ? "au-dessus de" : "sous"} ${far}`, `${Z[0].toUpperCase() + Z.slice(1)} tient. ${into ? `${up ? "La hausse" : "La baisse"} a peut-être seulement pris de la liquidité avant de repartir vers ${buy ? "le haut" : "le bas"}. ` : ""}Je continue ma séquence, sans me presser.`]);
    then.push(["ko", `Si elle clôture ${side} ${far}`, `${zK(z, "Ma FVG devient une IFVG", "Mon OB est cassé")} : scénario invalidé, je passe.${nx ? ` La zone suivante serait ${zK(nx.z, "la FVG", "l'OB")} ${nx.z.tf} ${f(nx.z.bot)} – ${f(nx.z.top)}${nx.mine ? "" : ", mais je ne trade pas " + zK(nx.z, "les FVG", "les OB") + " aujourd'hui"}.` : ""}`]);
    if (r.rv) then.push(["", "Où le prix peut aller", rvSay(r)]);
    wait.push(`La clôture ${z.tf} de ${h}`, x.n >= 2 ? "Ma zone tient toujours après cette clôture" : `La prise de liquidité dans ma zone, en ${ltfT()}`, conf);
  } else if (x.n === 4) {
    s = r.late ? "Ma confirmation est déjà passée. Je ne cours pas après le prix." : into ? "Ma confirmation est là, mais le prix va contre elle. Mon stop est déjà décidé : je ne le déplace pas." : "Le prix part dans mon sens, après ma confirmation.";
    wait.push(r.late ? "Une nouvelle séquence complète" : "Si je suis entré, je suis mon plan : stop, BE à 1R, objectif", "Si je ne suis pas entré à la clôture, je ne cours pas après");
  } else if (!into) {
    s = `Le prix part ${up ? "vers le haut" : "vers le bas"}, dans mon sens, mais sans ma confirmation. Je ne cours pas après.`;
    then.push(["", "S'il revient", `Il doit revenir dans ${Z} ${zt} et faire ma séquence. S'il ne revient pas, ce n'était pas mon trade.`]);
    wait.push(`Le retour du prix dans ${Z}`, "La prise de liquidité", conf);
  } else if (hitZ || x.n >= 1) {
    s = `${Z[0].toUpperCase() + Z.slice(1)} tient pour l'instant. Une réaction n'est pas encore une entrée.`;
    then.push(["ko", "Ce qui l'invalide", `Une clôture ${z.tf} ${side} ${far}.`]);
    if (x.n < 2) wait.push("La prise de liquidité dans ma zone"); wait.push(conf);
  } else {
    const e = buy ? z.top : z.bot, pc = (Math.abs(r.px - e) / r.px) * 100;
    s = `Le prix vient vite vers ${Z}, à ${fmtNum(pc, 2)} %. Arriver vite ne veut pas dire qu'${el} va tenir.`;
    then.push(["", "Quand il arrive", `Je laisse la bougie ${z.tf} qui touche ${Z} clôturer. Si elle clôture ${side} ${far}, je passe.`]);
    wait.push(`Le prix à ${f(e)}`, `La clôture ${z.tf} sans casser ${Z}`, "La prise de liquidité", conf);
  }
  if (r.bias && !r.al && g.d !== r.bias && g.brut && Math.abs(r.bLvl - r.px) / r.px < 0.05) then.push(["", "Côté Daily", `La tendance reste ${anBT(r.bias) === "haussier" ? "haussière" : "baissière"}. Alerte seulement si une bougie Daily clôture ${r.bias === 1 ? "sous" : "au-dessus de"} ${f(r.bLvl)}.`]);
  if (r.al) wait.push("La fin de l'alerte sur le Daily");
  return { g, t, s, see, why, then, wait, brut: g.brut };
}
function mvHtml(r, m) {
  const q = mvRead(r, m); if (!q) return `<div class="mv-w"></div>`;
  const ul = (L) => `<ul>${L.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  return `<div class="mv-w"><section class="card mv" aria-label="Ce qui se passe"><div class="mv-h"><small>Ce qui se passe</small><h2>${q.t}</h2><p>${q.s}</p></div>
    <div class="mv-g"><div><h3>Ce que je vois</h3>${ul(q.see)}</div>${q.why.length ? `<div><h3>Pourquoi ?</h3>${ul(q.why)}</div>` : ""}
    ${q.then.length ? `<div><h3>Ce que ça change</h3>${q.then.map(([k, a, b]) => `<p class="mv-t ${k}"><b>${a}</b>${b}</p>`).join("")}</div>` : ""}
    <div><h3>Ce que j'attends</h3><ol>${q.wait.map((x) => `<li>${x}</li>`).join("")}</ol></div></div></section></div>`;
}
