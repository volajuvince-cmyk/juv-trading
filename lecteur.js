/* Page Analyse : la séquence de Juvince dans l'ordre (biais journalier → FVG H4/H1 → Fibonacci → prix dans la zone → liquidité → FVG contraire ou breaker → clôture),
   dessinée sur le graphique. L'application lit, elle ne décide pas : ni signal, ni probabilité. */
"use strict";

/* le même graphique sert à l'Analyse, à la Journée et à la Semaine ; chaque page garde son unité de temps */
const AN = { res: {}, err: {}, busy: {}, sel: {}, chart: null, open: {}, late: false, get tf() { return this.sel[current()] || null; }, set tf(v) { this.sel[current()] = v; } };
const AN_MK = { analyse: () => A.market, preparation: () => P.market, semaine: () => (W.plan ? null : W.m) };
const anHere = () => { const f = AN_MK[current()]; return f ? f() : null; };
const AN_STEPS = ["Ma FVG", "Fibonacci", "Prix dans ma zone", "Prise de liquidité", "FVG contraire ou breaker", "Clôture au-delà"];
/* l'étape 5 porte le nom de ce que je demande */
const anSteps = () => AN_STEPS.map((s, i) => (i === 0 ? poiMa() : i === 4 && RULE.confs.length === 1 ? (RULE.confs[0] === "IFVG" ? "FVG contraire" : "Breaker") : s));
/* ma zone est une FVG ou un order block (OB) : les mots suivent */
const zK = (z, fvg, ob) => (z && z.ob ? ob : fvg);
const zAdj = (z) => zK(z, z.dir === 1 ? "haussière" : "baissière", z.dir === 1 ? "haussier" : "baissier");
const poiMa = () => (RULE.poi.length > 1 ? "Ma zone (FVG ou OB)" : RULE.poi[0] === "OB" ? "Mon OB" : "Ma FVG");
const poiNo = () => (RULE.poi.length > 1 ? "Aucune FVG ni aucun OB intact" : RULE.poi[0] === "OB" ? "Aucun OB intact" : "Aucune FVG intacte");
const anF = (r) => (v) => fmtNum(v, r.dec);
const anHr = (t) => new Date(t).toLocaleString("fr-CA", { timeZone: "America/Toronto", weekday: "short", hour: "2-digit", minute: "2-digit" });
const anHm = (t) => new Date(t).toLocaleTimeString("fr-CA", { timeZone: "America/Toronto", hour: "2-digit", minute: "2-digit" });
const anClose = (r) => r.x.at[3].t + TF_MS[r.x.tf]; // heure de clôture de la bougie de cassure
const anCan = (m) => isLive(m) || csvStatus(m).every((x) => x.count >= 30);

/* le biais journalier, en mots */
const anBT = (b) => (b === 1 ? "haussier" : "baissier");
const anGo = (b) => (b === 1 ? "achats" : "ventes");
/* le haut et le bas de la veille, en mots */
const pdN = (d) => (d === 1 ? "PDH" : "PDL");
/* le Daily est en alerte selon Dow : la tendance peut changer, je n'entre pas avant de savoir */
const alT = (r) => (r.bias === 1 ? "la tendance haussière peut changer" : "la tendance baissière peut changer");
const alHow = (r) => { const f = anF(r), up = r.bias === 1; return `${r.day0.cf != null ? `Changement confirmé par une clôture Daily ${up ? "sous" : "au-dessus de"} ${f(r.day0.cf)}` : `Pour confirmer le changement, il manque un repli, puis un nouveau BOS ${up ? "à la baisse" : "à la hausse"}`}. Alerte annulée par une clôture Daily ${up ? "au-dessus de" : "sous"} ${f(r.day0.lv)}.`; };
const holdT = (r) => (r.al ? `Alerte sur le Daily : ${alT(r)}` : `Attends : le ${pdN(r.pd.d)} n'est pas pris`);
const lostSay = (r) => { const z = r.lost, f = anF(r); return `${zK(z, "Ma FVG", "Mon OB")} ${z.tf} ${f(z.bot)} – ${f(z.top)} a cassé : une bougie ${z.tf} a clôturé ${z.dir === 1 ? "en dessous" : "au-dessus"}, ${anHr(z.at)}. ${zK(z, "Ce n'est plus une FVG, c'est une IFVG", "Il ne tient plus")} : ce scénario est invalidé.`; };
const pdWait = (r) => r.al ? `Attends : ${alT(r)}. ${alHow(r)}` : `Attends : la liquidité du jour est au ${pdN(r.pd.d)} (${anF(r)(r.pd.tgt)}), contre tes ${anGo(r.dir)}. Pas d'entrée tant qu'il n'est pas pris ou que la journée n'est pas finie.`;
function pdSay(r) {
  const q = r.pd, f = anF(r); if (!q) return "";
  if (q.d) return `La dernière bougie Daily a pris le ${q.d === 1 ? "bas" : "haut"} d'avant (${f(q.d === 1 ? q.pl : q.ph)}) en mèche, puis a clôturé à l'intérieur. ${q.hit ? `Le ${pdN(q.d)} à ${f(q.tgt)} a été touché : liquidité du jour déjà prise, je ne cours pas après.` : `Liquidité à viser : le ${pdN(q.d)} à ${f(q.tgt)}.`}`;
  return ({ 0: "La dernière bougie Daily n'a pris ni le haut ni le bas d'avant.", 2: "La dernière bougie Daily a pris les deux côtés : pas clair.", 3: `La dernière bougie Daily a clôturé ${q.lo < q.pl && !(q.hi > q.ph) ? "sous le bas" : q.hi > q.ph && !(q.lo < q.pl) ? "au-dessus du haut" : "au-delà"} d'avant : ce n'est pas un rejet.` })[q.pris] + " Je garde la tendance.";
}
/* le PDH ou le PDL pris dans ma zone : la prise de liquidité est aussi celle de la veille */
const pdzN = (r) => `${pdN(-r.dir)} ${anF(r)(r.pdz.p)} pris dans ma ${r.cont ? "FVG M15" : "zone"}`;
const pdzSay = (r) => (r.pdz ? `${pdzN(r)}. ` : "");
function anPd(r) {
  const q = r.pd, f = anF(r); if (!q) return "";
  const one = (d) => { const v = d === 1 ? q.hi : q.lo, t = d === 1 ? q.hT : q.lT; return `<span class="${q.d === d ? "on" : ""}"><small>${pdN(d)} · ${d === 1 ? "haut" : "bas"} de la veille</small><b>${f(v)}</b><small>${t ? "✓ déjà pris" : q.d === d ? "à viser" : "pas encore pris"}</small></span>`; };
  return `<div class="pdl"><div>${one(1)}${one(-1)}</div><p>${pdSay(r)}</p>${r.pdHold && !r.al ? `<p class="k-warn"><b>${pdWait(r)}</b></p>` : ""}</div>`;
}
/* au-delà de ma zone : les liquidités que le prix va chercher, puis le retournement possible */
const rvN = (r) => (r.rv.dir === -1 ? "buy-side" : "sell-side");
function rvSay(r) {
  const v = r.rv, f = anF(r), sell = v.dir === -1, x = v.x, L = v.left;
  if (L.length) return `Il reste ${L.length > 1 ? `${L.length} liquidités ${rvN(r)} H4` : `une liquidité ${rvN(r)} H4`} ${sell ? "au-dessus" : "en dessous"} : ${L.slice(0, 3).map((q) => f(q.p)).join(" · ")}${L.length > 3 ? `${L.length > 4 ? " …" : " ·"} ${f(L[L.length - 1].p)}` : ""}. Le prix peut aller ${L.length > 1 ? "les" : "la"} chercher : pas de retournement avant.`;
  const s = `${v.P.length > 1 ? "Les" : "La"} ${rvN(r)} H4 ${sell ? "au-dessus" : "en dessous"} ${v.P.length > 1 ? "sont prises" : "est prise"} (${v.P.map((q) => f(q.p)).join(" · ")}) : un retournement devient possible, pas certain. `;
  if (!x || x.n < 3) return `${s}Il manque encore ${suT()}.`;
  const q = x.at[2].z, nm = `${x.conf === "Breaker" ? "le breaker" : "la FVG contraire"} ${x.tf} ${f(q.bot)} – ${f(q.top)}`;
  return x.n === 3 ? `${s}Le plus proche à casser : ${nm}, par une clôture ${sell ? `sous ${f(q.bot)}` : `au-dessus de ${f(q.top)}`}.` : `${s}Une bougie ${x.tf} a clôturé ${sell ? "sous" : "au-dessus de"} ${nm}, ${anHr(x.at[3].t + TF_MS[x.tf])}.`;
}
const rvT = (r) => (r.rv.left.length ? `J'attends la prise des ${rvN(r)}` : !r.rv.x || r.rv.x.n < 3 ? "Liquidités prises, retournement possible" : r.rv.x.n === 3 ? "Retournement possible : j'attends la clôture" : "Retournement confirmé en clôture");
/* où en est ta séquence : 0 à 6 étapes faites */
function anStage(r) { return !r.zone ? 0 : 2 + r.x.n; }
/* ce que tu fais maintenant, en une phrase */
function anNow(r, m) {
  const f = anF(r), z = r.zone, buy = r.dir === 1, x = r.x;
  if (!z) {
    const bad = r.a.bad || r.b.bad, c = r.con;
    if (r.lost && r.rv) return { k: "wait", t: rvT(r), s: `${lostSay(r)} ${rvSay(r)}${r.rv.x && r.rv.x.n === 4 ? " C'est une lecture : ce n'est pas une entrée de mon plan." : ""}` };
    if (c) return { k: "stop", t: "Je passe, c'est contre la tendance", s: `${r.lost ? lostSay(r) + " " : ""}${zK(c, "La FVG", "L'OB")} ${c.tf} ${zAdj(c)} ${f(c.bot)} – ${f(c.top)} demande des ${anGo(c.dir)}, mais le Daily est ${anBT(r.bias)}. J'attends une zone pour des ${anGo(r.bias)}.` };
    if (r.lost) return { k: "stop", t: "Scénario invalidé, je passe", s: `${lostSay(r)} J'attends une nouvelle zone.` };
    return { k: "stop", t: "Je passe", s: bad ? `${zK(bad, "La FVG", "L'OB")} ${bad.tf} est en ${bad.side.toLowerCase()} : mauvais côté du Fibonacci.` : `${poiNo()} ${zNo()}.` };
  }
  const zt = `${f(z.bot)} – ${f(z.top)}`;
  if (r.against) return { k: "stop", t: "Contre la tendance", s: `Tu suis une zone pour des ${anGo(r.dir)}, mais le Daily est ${anBT(r.bias)}. Je la lis pour t'aider à comprendre, pas pour entrer.` };
  const over = x.n < 4 && !r.cont && (buy ? r.px < z.bot : r.px > z.top), zc = anHm(closeOf(r.data[z.tf], z.tf, +r.at)), far = f(buy ? z.bot : z.top);
  if (r.live && over && (x.n > 0 || RULE.clot)) return { k: "live", t: `${zK(z, "Ma FVG", "Mon OB")} peut casser`, s: `Le prix est ${buy ? "sous" : "au-dessus de"} ${far}. La bougie ${z.tf} clôture à ${zc} : si elle clôture ${buy ? "en dessous" : "au-dessus"}, mon scénario est invalidé. Je n'entre pas avant.${r.rv ? " " + rvSay(r) : ""}` };
  if (r.al && !r.late && !mkOf(m).ref) return { k: "wait", t: holdT(r), s: `Pas d'entrée pour l'instant. ${alHow(r)} Séquence : ${anStage(r)}/6.` };
  if (r.hold && x.n > 0 && !r.late) return { k: "wait", t: holdT(r), s: `La liquidité du jour est ${r.pd.d === 1 ? "en haut" : "en bas"}, à ${f(r.pd.tgt)}, contre tes ${anGo(r.dir)}. Pas d'entrée tant qu'elle n'est pas prise ou que la journée n'est pas finie. Séquence : ${anStage(r)}/6.` };
  if (x.n === 0) {
    if (r.px <= z.top && r.px >= z.bot) return { k: "wait", t: "Le prix est dans ma zone", s: RULE.clot && r.live ? `J'attends la clôture de la bougie ${z.tf} à ${zc}. Avant, elle peut encore casser ${zK(z, "ma FVG", "mon OB")} : je ne trace rien.` : `Je passe en ${ltfT("et")}. J'attends la prise de liquidité.` };
    const edge = buy ? z.top : z.bot, pc = (Math.abs(r.px - edge) / r.px) * 100;
    return { k: "wait", t: "J'attends le prix", s: (buy ? r.px < z.bot : r.px > z.top) ? `Il a dépassé ma zone. Si une bougie ${z.tf} clôture ${buy ? "sous" : "au-dessus de"} ${f(edge === z.top ? z.bot : z.top)}, ${zK(z, "elle n'est plus valable", "il n'est plus valable")}.` : `Il doit ${buy ? "descendre" : "monter"} jusqu'à ${f(edge)} (${fmtNum(pc, 2)} %).` };
  }
  const c = r.cont, ct = c ? `Continuation, vers ${buy ? "la buy-side" : "la sell-side"} à ${f(c.tgt)}. ` : "";
  if (x.n === 1 && c) return { k: "wait", t: "Continuation : j'attends la liquidité", s: `Le prix est revenu dans la FVG M15 ${f(c.bot)} – ${f(c.top)}, et elle tient. Il doit prendre le dernier petit ${buy ? "creux" : "sommet"}. Je ne rentre pas encore.` };
  if (x.gate) return { k: "wait", t: `J'attends la clôture ${z.tf} de ${anHm(x.gate)}`, s: `Le prix a touché ma zone ${zt}. Tant que cette bougie ${z.tf} n'a pas clôturé, elle peut la casser : je ne trace rien. Si elle tient, je passe en ${ltfT("et")}.` };
  if (x.n === 1) return { k: "wait", t: "J'attends la prise de liquidité", s: x.need != null ? `Le prix doit ${buy ? "passer sous" : "dépasser"} ${f(x.need)}, le ${buy ? "creux" : "sommet"} laissé dans ma zone. Je ne rentre pas encore.` : `Le prix a touché ma zone ${zt}. Je ne rentre pas encore.` };
  if (x.n === 2) return { k: "wait", t: RULE.confs[0] === "IFVG" ? "Je trace la FVG contraire" : "Je trace le breaker", s: `${ct}La liquidité est prise. ${pdzSay(r)}Il manque ${suT()}.` };
  if (x.n === 3 && (buy ? r.px > x.at[2].z.top : r.px < x.at[2].z.bot)) return { k: "live", t: "Ça casse, j'attends la clôture", s: `Le prix est au-delà. La bougie ${x.tf} clôture à ${anHm(Math.ceil(Date.now() / TF_MS[x.tf]) * TF_MS[x.tf])}. Pas d'entrée avant.` };
  if (x.n === 3) return { k: "wait", t: "J'attends la clôture", s: `${ct}${pdzSay(r)}Une bougie ${x.tf} doit clôturer ${buy ? "au-dessus de" : "sous"} ${f(buy ? x.at[2].z.top : x.at[2].z.bot)}. Une mèche ne compte pas.` };
  if (mkOf(m).ref) return { k: "wait", t: "Séquence complète", s: "Le DXY est ma boussole : je ne le trade pas." };
  if (r.late) return { k: "stop", t: "Trop tard, je ne cours pas après", s: `La cassure ${x.tf}${c ? " de la continuation" : ""} a clôturé ${anHr(anClose(r))}. ${anRes(r)}J'attends une nouvelle séquence.` };
  if (r.k === "aplus") return { k: "go", t: "Ma confirmation est là", s: `${c ? "Continuation. " : ""}${x.conf} cassé en clôture ${x.tf}. Je passe par ma checklist avant tout.` };
  return { k: "wait", t: "Séquence complète, mais hors plan", s: "Regarde le bandeau du jour : je ne prends pas ce trade." };
}
/* ce que la cassure passée a donné */
const AN_RES = { open: "Depuis, ni le stop ni TP1 n'ont été touchés.", tp1: "Depuis, TP1 (1R) a été touché.", get tp2() { return `Depuis, l'objectif ${rT(PLAN.tp)} a été touché.`; }, be: "Depuis, TP1 puis retour à l'entrée : BE.", sl: "Depuis, le stop a été touché." };
const anRes = (r) => (r.past && r.past.res ? AN_RES[r.past.res] + " " : "");
/* aujourd'hui, ai-je le droit de trader ce marché ? */
function anDay(r, m) {
  if (mkOf(m).ref) return "";
  const tags = r.dq.reasons.map((q) => `<span class="chip ${q.k === "bad" ? "red" : "gold"}">${esc(q.s || q.t)}</span>`).join("");
  const l = r.dq.k === "bad" ? ["bad", "Aujourd'hui, pas de trade"] : !r.day ? ["off", "Pas un jour de mon plan"] : !r.ses ? ["off", "Hors de mes sessions"] : r.dq.k === "warn" ? ["warn", "Prudence aujourd'hui"] : ["ok", `${r.ses.id} en cours`];
  return `<div class="an-day d-${l[0]}"><b>${l[1]}</b>${tags}${r.dq.k === "bad" ? "<span>La lecture reste utile pour t'entraîner.</span>" : ""}</div>`;
}

/* règle du Fibonacci : discount en bas, premium en haut, ma zone et le prix dessus */
function anFib(r) {
  if (!r.leg) return "";
  const f = anF(r), { lo, hi, eq } = r.leg, pc = (v) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100)), z = r.zone, buy = r.dir === 1;
  const p = pc(r.px);
  return `<div class="fb" role="img" aria-label="Fibonacci : zone en ${z.side}, prix à ${Math.round(p)} % du mouvement">
    <div class="fb-px" style="left:${p}%"><span class="${p > 80 ? "r" : p < 20 ? "l" : ""}">Prix ${f(r.px)}</span></div>
    <div class="fb-b"><i class="${buy ? "good" : ""}">Discount</i><i class="${buy ? "" : "good"}">Premium</i>
      <u class="${buy ? "up" : "dn"}" style="left:${pc(z.bot)}%;width:${Math.max(1.5, pc(z.top) - pc(z.bot))}%"></u></div>
    <div class="fb-l"><span>${f(lo)}</span><span>50 % · ${f(eq)}</span><span>${f(hi)}</span></div></div>`;
}
/* la première règle : le sens du Daily, et le prix qui le ferait changer */
function anBias(r) {
  if (!RULE.day) return "";
  const b = r.bias, f = anF(r), up = b === 1;
  if (!b) return `<div class="bj"><i>D</i><div><small>Biais journalier</small><b>${r.bKnown ? "Pas encore clair" : "À vérifier par toi"}</b><p>${r.bKnown ? "Le Daily n'a pas encore choisi son sens. Je suis plus exigeant." : "Il manque des bougies pour lire le Daily. Regarde-le sur TradingView avant ta FVG H4."}</p></div></div>`;
  const pc = (v) => `${f(v)} (à ${fmtNum((Math.abs(r.px - v) / r.px) * 100, 1)} %)`;
  if (r.al) return `<div class="bj al"><i>D</i><div><small>Biais journalier · alerte</small><b>${up ? "▲ Haussier" : "▼ Baissier"}, mais ça peut changer</b>
    <p>${anHr(r.day0.aT)}, une bougie Daily a clôturé ${up ? "sous un creux qui devait tenir" : "au-dessus d'un sommet qui devait tenir"}. ${alHow(r)} D'ici là, pas d'entrée.</p></div></div>`;
  return `<div class="bj ${up ? "up" : "dn"}"><i>D</i><div><small>Biais journalier</small><b>${up ? "▲ Haussier" : "▼ Baissier"} : ${mkOf(r.m).ref ? (up ? "le dollar monte" : "le dollar baisse") : `seulement des ${anGo(b)}`}</b>
    <p>${up ? "Creux et sommets de plus en plus hauts" : "Sommets et creux de plus en plus bas"}, depuis le ${new Date(r.day0.since).toLocaleDateString("fr-CA", { timeZone: "America/Toronto", day: "numeric", month: "long" })}. Alerte si une bougie Daily clôture ${up ? "sous" : "au-dessus de"} ${pc(r.bLvl)}.</p></div></div>`;
}
function anPath(r) {
  const f = anF(r), n = anStage(r), x = r.x, z = r.zone, bad = r.con ? null : r.a.bad || r.b.bad, buy = r.dir === 1;
  const d = [
    z ? `${zK(z, "FVG", "OB")} ${z.tf} ${zAdj(z)} → ${buy ? "achats" : "ventes"}<br>${f(z.bot)} – ${f(z.top)}${r.mine ? "<br>Zone choisie par moi" : z.tf === "H1" && RULE.h4 ? "<br>Rien de valable en H4" : ""}${r.against ? "<br><b class=\"bj-x\">Contre le Daily</b>" : ""}` : bad ? `${bad.tf} ${f(bad.bot)} – ${f(bad.top)}` : r.con ? `${zK(r.con, "FVG", "OB")} ${r.con.tf} ${zAdj(r.con)} ${f(r.con.bot)} – ${f(r.con.top)}<br>Contre le Daily : pas pour moi` : `Aucune ${zNo().replace("ni en", "ni")}`,
    z ? `${r.leg.n === "dernier swing" ? "Dernier swing" : "Grand mouvement"} ${r.leg.dir === -1 ? `${f(r.leg.hi)} → ${f(r.leg.lo)}` : `${f(r.leg.lo)} → ${f(r.leg.hi)}`}${RULE.fib ? `<br>En ${z.side.toLowerCase()} : valable` : `<br>Le côté du 50 % n'est pas dans mes règles`}${RULE.fib && z.bot < r.leg.eq && z.top > r.leg.eq ? "<br>Elle touche le 50 % : vérifie ton tracé" : ""}` : bad ? `En ${bad.side.toLowerCase()} : pas valable` : "",
    x.n >= 1 ? `${r.cont ? `FVG M15 laissée ${buy ? "par la hausse" : "par la baisse"}<br>${f(r.cont.bot)} – ${f(r.cont.top)}<br>` : ""}${anHr(x.at[0].t)}${x.gate ? `<br><b>J'attends la clôture ${z.tf} de ${anHm(x.gate)}</b>` : ""}` : z ? (r.where === "En cours" ? "Pas encore" : r.where) : "",
    x.n >= 2 ? `${f(x.at[1].lvl)}<br>${anHr(x.at[1].t)}${r.pdz ? `<br><b>${pdzN(r)}</b>` : ""}` : `En ${ltfT()}`,
    x.n >= 3 ? `${x.at[2].conf === "Breaker" ? "Breaker" : "FVG"} ${x.tf}<br>${f(x.at[2].z.bot)} – ${f(x.at[2].z.top)}` : "",
    x.n >= 4 ? `${x.tf} · ${anHr(anClose(r))}` : "Une mèche ne compte pas",
  ];
  // sans zone valable, la séquence s'arrête : à la FVG s'il n'y en a pas, au Fibonacci si elle est du mauvais côté
  const done = z ? n : bad ? 1 : 0;
  return `${anBias(r)}${anPd(r)}${z && x.n ? `<p class="note"><b>${r.cont ? "Continuation" : "Première entrée"}</b> : ${r.cont ? `ma première entrée est confirmée, et ${buy ? "la buy-side" : "la sell-side"} à ${f(r.cont.tgt)} ${x.n === 4 ? "restait" : "reste"} à prendre.` : `je lis le passage du prix dans ma zone ${z.tf}.`}</p>` : ""}<ol class="ap">${anSteps().map((t, i) => `<li class="${i < done ? "ok" : i === done ? (z ? "cur" : "ko") : ""}"><i>${i < done ? "✓" : i === done && !z ? "✕" : i + 1}</i><div><b>${i === 2 && r.cont ? "Prix dans ma FVG M15" : t}</b><small>${d[i]}</small></div></li>`).join("")}</ol>
    ${r.past ? `<p class="note">${r.held ? "Cette séquence est finie. Je la garde à l'écran jusqu'à la prochaine prise de liquidité (4 h au plus)." : `Dernière cassure : ${anHr(r.past.t)} (${r.past.tf}). ${anRes(r)}Je lis la séquence suivante.`}</p>` : ""}
    ${r.rv ? `<p class="note"><b>Au-delà de ma zone</b><br>${r.rv.P.map((q) => `${q.t != null ? "✓" : "○"} ${rvN(r)} H4 ${f(q.p)} · ${q.t != null ? `prise, ${anHr(q.t)}` : "pas encore prise"}`).join("<br>")}</p>` : ""}
    ${r.lost && zKey(r.lost) !== zKey(z) ? `<p class="note k-warn">${lostSay(r)}</p>` : ""}
    ${x.restart ? `<p class="note">Une cassure précédente a échoué (stop touché) : c'est une nouvelle séquence.</p>` : ""}`;
}
/* les autres FVG valables : à moi de changer si je vois une meilleure zone d'attaque */
function anZones(r) {
  const f = anF(r), away = (z) => (r.px > z.top ? r.px - z.top : r.px < z.bot ? z.bot - r.px : 0);
  const L = [...r.others].sort((a, b) => !!a.z.con - !!b.z.con || away(a.z) - away(b.z)).slice(0, 6);
  if (!L.length && !r.mine) return "";
  return `<div class="az"><h3>Mes autres zones</h3>${r.mine ? `<p class="note">Je suis la zone que tu as choisie, jusqu'à ce qu'elle casse. <button type="button" class="btn ghost" data-az="">Revenir au choix automatique</button></p>` : ""}
    ${L.map(({ z, n }) => `<div class="az-r"><div><b class="${z.dir === 1 ? "pos" : "neg"}">${z.dir === 1 ? "▲ Achats" : "▼ Ventes"} ${zK(z, "FVG", "OB")} ${z.tf}</b><span>${f(z.bot)} – ${f(z.top)}</span><small>${z.con ? "<b class=\"bj-x\">Contre le Daily</b> · " : ""}${esc(z.leg.n)} · ${away(z) ? `à ${fmtNum((away(z) / r.px) * 100, 2)} %` : "prix dedans"} · ${n}/6</small></div><button type="button" class="btn ghost" data-az="${esc(zKey(z))}" aria-label="Suivre ${zK(z, "la FVG", "l'OB")} ${z.tf} ${f(z.bot)} – ${f(z.top)}">Suivre</button></div>`).join("")}</div>`;
}
/* repères : seulement ce qui sert à décider */
function anMarks(r) {
  const f = anF(r), c = [];
  if (r.liq != null && !posOf(r)) c.push(["Prochaine liquidité H4", f(r.liq), ""]);
  return c.length ? `<div class="am">${c.map(([a, b, k]) => `<div class="${k}"><small>${a}</small><b>${b}</b></div>`).join("")}</div>` : "";
}

/* ═════════ graphique ═════════ */
const AN_SHOW = { D: 100, H4: 90, H1: 110, M30: 70, M15: 72 }, AN_AHEAD = 12;
/* bougies clôturées, plus celle en cours reconstruite avec le M15 : le graphique finit toujours au prix du jour */
function anBars(r, tf) {
  const T = r.tick, C = r.data.M15, M = T && T.t > C[C.length - 1].t ? [...C, T] : C;
  if (tf === "M15") return M;
  const B = tf === "M30" ? m30From(C) : r.data[tf], end = B[B.length - 1].t + TF_MS[tf], w = M.filter((b) => b.t >= end);
  if (!w.length || w[w.length - 1].t >= end + TF_MS[tf]) return B;
  return [...B, { t: end, o: w[0].o, h: Math.max(...w.map((b) => b.h)), l: Math.min(...w.map((b) => b.l)), c: w[w.length - 1].c }];
}
const anTf = (r) => (AN.tf === "D" && !r.data.D ? null : AN.tf) || (current() === "semaine" ? (r.zone ? r.zone.tf : "H4") : current() === "preparation" && !P.app ? prepTf(getPrep(P.date, r.m)) : r.x.n >= 1 ? r.x.tf  : r.zone ? r.zone.tf : "H4");
/* ce que l'application a lu, à dessiner */
function anShapes(r, tf, B) {
  const f = anF(r), last = B.length - 1, z = r.zone, x = r.x, buy = r.dir === 1, big = tf === "H4" || tf === "H1" || tf === "D", prices = [r.px];
  const idx = (t) => anIdx(B, t);
  const boxes = [], lines = [], dots = [];
  if (z) { boxes.push({ i: idx(z.ob ? r.data[z.tf][z.i0].t : z.tEnd - TF_MS[z.tf]), top: z.top, bot: z.bot, c: buy ? TR_COL.up : TR_COL.dn, n: tf === "D" ? "" : `${zK(z, "Ma FVG", "Mon OB")} ${z.tf}` }); prices.push(z.top, z.bot); }
  // sur le Daily : seulement le biais et le niveau qui le ferait changer
  if (tf === "D") {
    if (r.bias && r.al) [[r.day0.cf, "Confirme le changement", r.bias === 1 ? TR_COL.dn : TR_COL.up, r.day0.aT], [r.day0.lv, "Annule l'alerte", r.bias === 1 ? TR_COL.up : TR_COL.dn, r.day0.lvT]].forEach(([p, n, c, t]) => { if (p == null) return; lines.push({ i: idx(t), p, n, c }); prices.push(p); });
    else if (r.bias) { lines.push({ i: idx(r.bT), p: r.bLvl, n: `Alerte ${r.bias === 1 ? "en dessous" : "au-dessus"}`, c: r.bias === 1 ? TR_COL.up : TR_COL.dn }); prices.push(r.bLvl); }
    return { boxes, lines, dots, prices, fc: null };
  }
  // le haut et le bas de la veille ; en M30 et M15 ils ne changent pas l'échelle
  if (r.pd) [[1, r.pd.hi, r.pd.hT], [-1, r.pd.lo, r.pd.lT]].forEach(([d, p, k]) => { lines.push({ i: idx(r.pd.t0), p, n: `${pdN(d)}${k ? " pris" : r.pd.d === d ? " · à viser" : ""}`, c: TR_COL.liq, d: r.pd.d !== d }); if (big) prices.push(p); });
  if (z && big) { const i = idx(r.legT); [[r.leg.eq, `50 % · ${f(r.leg.eq)}`, "#e4e4e7"], [r.leg.lo, "Bas du mouvement", TR_COL.liq], [r.leg.hi, "Haut du mouvement", TR_COL.liq]].forEach(([p, n, c]) => { lines.push({ i, p, n, c, d: p !== r.leg.eq }); prices.push(p); }); }
  if (!big && r.cont) { boxes.push({ i: idx(r.cont.t) - 2, top: r.cont.top, bot: r.cont.bot, c: buy ? TR_COL.up : TR_COL.dn, n: "FVG M15 · continuation" }); prices.push(r.cont.top, r.cont.bot); }
  if (!big && x.n >= 2) { lines.push({ i: Math.max(0, idx(x.at[1].t) - 14), e: idx(x.at[1].t), p: x.at[1].lvl, n: `Liquidité prise${r.pdz ? ` · ${pdN(-r.dir)}` : ""}`, c: "#ffffff" }); prices.push(x.at[1].lvl); }
  if (!big && x.n >= 3) {
    const q = x.at[2]; boxes.push({ i: idx(q.t) - 2, e: x.n === 4 ? idx(x.at[3].t) : null, top: q.z.top, bot: q.z.bot, c: TR_COL.b, n: q.conf === "Breaker" ? "Breaker" : "FVG contraire" }); prices.push(q.z.top, q.z.bot);
    if (x.n === 3) lines.push({ i: idx(q.t), p: buy ? q.z.top : q.z.bot, n: "Clôture attendue au-delà", c: TR_COL.b, d: true });
  }
  if (!big && x.n === 4) {
    const k = idx(x.at[3].t); dots.push({ i: k, p: B[k].c, n: "Clôture : cassé", c: "#ffffff", s: buy ? 1 : -1 });
  }
  // au-delà de ma zone : les liquidités H4, et ce que je dois casser si elles sont toutes prises
  if (r.rv) {
    r.rv.P.forEach((q) => { lines.push({ i: Math.max(0, idx(q.t != null ? q.t : r.lastBar) - 20), e: q.t != null ? idx(q.t) : null, p: q.p, n: `${r.rv.dir === -1 ? "BSL" : "SSL"} H4${q.t != null ? " prise" : ""}`, c: TR_COL.liq, d: q.t == null }); if (big || q.t != null || q === r.rv.left[0]) prices.push(q.p); });
    const y = r.rv.x; if (!big && y && y.n >= 3 && !(x.n >= 3 && x.at[2].z.top === y.at[2].z.top)) { const q = y.at[2]; boxes.push({ i: idx(q.t) - 2, e: y.n === 4 ? idx(y.at[3].t) : null, top: q.z.top, bot: q.z.bot, c: TR_COL.b, n: q.conf === "Breaker" ? "Breaker" : "FVG contraire" }); prices.push(q.z.top, q.z.bot); }
  }
  // ma position, sur toutes les unités ; la page Semaine a déjà la sienne dans la prévision
  const P = current() === "semaine" ? null : posOf(r);
  if (P) prices.push(P.sl, P.tp2, ...(P.liq && P.lr <= 5 ? [P.liq.p] : []));
  if (current() === "analyse") svShapes(r, tf, B, { boxes, lines, dots, prices });
  return { boxes, lines, dots, prices, fc: P ? posDraw(P, B, f) : null };
}
const anIdx = (B, t) => { if (t <= B[0].t) return 0; let i = B.length - 1; while (i > 0 && B[i].t > t) i--; return i; };
/* le calque : zones, lignes, points, et la prévision s'il y en a une (fc) */
function anLayer({ boxes, lines, dots, prices, fc }) {
  let ch = null, se = null;
  const draw = (g, size) => {
    const X = (i) => ch.timeScale().logicalToCoordinate(i), Y = (p) => se.priceToCoordinate(p), W = size.width, used = [];
    g.font = "600 11px Inter, system-ui, sans-serif"; g.textBaseline = "middle";
    const tag = (s, x0, y, c) => { const w = g.measureText(s).width + 10, a = Math.max(2, Math.min(W - w - 2, x0)); let yy = y; for (let k = 0; k < 8 && used.some((u) => Math.abs(u.y - yy) < 17 && a < u.a + u.w && a + w > u.a); k++) yy += 17; used.push({ a, w, y: yy }); g.fillStyle = "rgba(10,10,12,.88)"; g.fillRect(a, yy - 8, w, 16); g.fillStyle = c; g.fillText(s, a + 5, yy + 0.5); };
    boxes.forEach((b) => { const a = X(b.i), y0 = Y(b.top), y1 = Y(b.bot), e = b.e != null ? X(b.e) : W + 4; if (a == null || y0 == null) return; g.globalAlpha = 0.22; g.fillStyle = b.c; g.fillRect(a, y0, e - a, Math.max(2, y1 - y0)); g.globalAlpha = 1; g.strokeStyle = b.c; g.lineWidth = 1; g.strokeRect(a, y0, e - a, Math.max(2, y1 - y0)); });
    lines.forEach((l) => { const a = X(l.i), y = Y(l.p); if (y == null) return; g.setLineDash(l.d ? [5, 4] : []); g.strokeStyle = l.c; g.lineWidth = 1.3; g.beginPath(); g.moveTo(a, y); g.lineTo(l.e != null ? X(l.e) : W, y); g.stroke(); });
    g.setLineDash([]);
    if (fc) fc(g, X, Y, W, tag);
    dots.forEach((d) => { const a = X(d.i), y = Y(d.p); if (y == null) return; g.fillStyle = d.c; g.beginPath(); g.arc(a, y, 5, 0, 7); g.fill(); if (d.n) tag(d.n, a + 9, y, d.c); });
    boxes.forEach((b) => b.n && tag(b.n, Math.max(4, X(b.i) + 3), (Y(b.top) + Y(b.bot)) / 2, b.c));
    lines.forEach((l) => tag(l.n, Math.max(4, X(l.i) + 3), Y(l.p) - 11, l.c));
  };
  const view = { zOrder: () => "top", renderer: () => ({ draw: (t) => t.useMediaCoordinateSpace(({ context, mediaSize }) => { context.save(); draw(context, mediaSize); context.restore(); }) }) };
  return { attached: (p) => { ch = p.chart; se = p.series; }, detached: () => {}, updateAllViews: () => {}, paneViews: () => [view], autoscaleInfo: () => ({ priceRange: { minValue: Math.min(...prices), maxValue: Math.max(...prices) } }) };
}
/* les heures à venir, sans le week-end quand le marché est fermé */
function anNext(m, t, tf, n) {
  const always = mkOf(m).synth || m === "BTC", out = [];
  const shut = (x) => { const d = new Date(x), w = d.getUTCDay(), h = d.getUTCHours(); return w === 6 || (w === 5 && h >= 22) || (w === 0 && h < 22); };
  while (out.length < n) { t += TF_MS[tf]; if (always || !shut(t)) out.push(t); }
  return out;
}
function anMount(r, tf) {
  if (AN.chart) { AN.chart.remove(); AN.chart = null; }
  const box = document.getElementById("anChart");
  if (!box) return;
  if (box.firstChild) box.textContent = "";
  const L = LightweightCharts, seen = new Set(), B = anBars(r, tf).slice(-300).filter((b) => { const t = trTime(b.t, tf); if (seen.has(t)) return false; seen.add(t); return true; });
  const key = [current(), r.m, tf].join("|"), small = box.clientWidth < 480, S = current() === "preparation" && !P.app ? prepShapes(r, tf, B) : anShapes(r, tf, B);
  const ahead = current() === "semaine" && tf !== "D" ? trAdd(S, trData(r.m), tf, B, small) : AN_AHEAD;
  const ch = L.createChart(box, { autoSize: true, layout: { background: { color: "transparent" }, textColor: "#a1a1aa", fontFamily: "Inter, system-ui, sans-serif" }, grid: { vertLines: { color: "rgba(255,255,255,.035)" }, horzLines: { color: "rgba(255,255,255,.035)" } }, rightPriceScale: { borderColor: "#33333a", scaleMargins: { top: 0.1, bottom: 0.08 } }, timeScale: { borderColor: "#33333a", timeVisible: true }, localization: { locale: "fr-CA" }, handleScroll: { vertTouchDrag: false } });
  const se = ch.addSeries(L.CandlestickSeries, { upColor: "#26a69a", downColor: "#ef5350", wickUpColor: "#26a69a", wickDownColor: "#ef5350", borderVisible: false, priceFormat: { type: "price", precision: r.dec, minMove: 1 / 10 ** r.dec } });
  const rows = B.map((b) => ({ time: trTime(b.t, tf), open: b.o, high: b.h, low: b.l, close: b.c })).sort((a, b) => a.time - b.time);
  anNext(r.m, B[B.length - 1].t, tf, ahead).forEach((t) => { const time = trTime(t, tf); if (time > rows[rows.length - 1].time) rows.push({ time }); });
  se.setData(rows); se.attachPrimitive(anLayer(S));
  const show = Math.round(AN_SHOW[tf] * (small ? 0.5 : 1));
  ch.timeScale().setVisibleLogicalRange({ from: B.length - show, to: B.length + ahead - 1 });
  if (AN.zoom && AN.zoom.key === key) ch.timeScale().setVisibleLogicalRange(AN.zoom.r); // garde ton zoom
  ch.timeScale().subscribeVisibleLogicalRangeChange((v) => { if (v && AN.chart === ch) AN.zoom = { key, r: v }; });
  AN.chart = ch; AN.se = se;
}

/* ═════════ lecture : automatique à l'ouverture, puis à chaque clôture M15 ═════════ */
const anMiss = (r) => r.live && r.lastBar < (m15Slot(Date.now()) - 1) * 900000 && Date.now() % 900000 < 180000 && Date.now() - r.at > 15000; // la bougie clôturée n'était pas encore servie
const anOld = (m) => { const r = AN.res[m]; return !r || m15Slot(r.at.getTime()) !== m15Slot(Date.now()) || anMiss(r); };
async function anRead(m) {
  if (AN.busy[m] || !anCan(m)) return;
  AN.busy[m] = true; delete AN.err[m]; if (!AN.res[m]) anPaint();
  if (AN.res[m] && anMiss(AN.res[m])) Object.keys(ONCE).filter((k) => /\|(M15|15)$/.test(k)).forEach((k) => delete ONCE[k]);
  try { AN.res[m] = await runAnalysis(m); } catch (e) { AN.err[m] = e.message || String(e); }
  delete AN.busy[m]; anPaint();
}
/* la lecture du moment d'un marché, relue seulement si une bougie a clôturé depuis */
async function anGet(m) {
  while (AN.busy[m]) await new Promise((ok) => setTimeout(ok, 200));
  if (anOld(m)) { delete AN.err[m]; await anRead(m); }
  if (AN.err[m] || !AN.res[m]) throw new Error(AN.err[m] || "pas de bougies pour ce marché");
  return AN.res[m];
}
/* le marché affiché d'abord ; dans l'Analyse, mes priorités ensuite, l'une après l'autre */
async function anAuto() {
  const pg = current(), first = anHere();
  if (!first || document.hidden) return;
  for (const m of pg === "analyse" ? [first, ...(torontoNow().wd === 6 ? SYNTHS : MK.filter((x) => x.prio).map((x) => x.id))] : [first]) if (current() === pg && anCan(m) && anOld(m) && !AN.err[m]) await anRead(m);
}
/* le prix en direct, toutes les 10 s : phrase, Fibonacci et dernière bougie bougent sans redessiner la page */
async function anTick() {
  const m = anHere(), r = m && AN.res[m];
  if (document.hidden || !r || !r.live || AN.busy[m]) return;
  let b; try { b = await liveTick(m); } catch (e) { return; }
  if (!b || r !== AN.res[m] || m !== anHere()) return;
  if (b.t > r.lastBar) r.tick = b;
  r.px = b.c; r.seen = Date.now();
  const put = (s, h) => { const e = document.querySelector(s); if (e) e.outerHTML = h; };
  if (current() === "analyse") { put(".an-now", anNowHtml(r, m)); put(".mv-w", mvHtml(r, m)); svTick(r); }
  put(".fb", anFibHere(r));
  if (AN.se && document.getElementById("anChart") && AN.tf !== "TV") {
    const tf = anTf(r), l = anBars(r, tf).slice(-1)[0];
    try { AN.se.update({ time: trTime(l.t, tf), open: l.o, high: l.h, low: l.l, close: l.c }, true); } catch (e) { /* redessiné à la prochaine clôture */ }
  }
}
function anNowHtml(r, m) {
  const now = anNow(r, m);
  return `<section class="card an-now n-${now.k}"><div><small>${esc(m)} · ${fmtNum(r.px, r.dec)} · ${r.live ? "à " + new Date(r.seen || r.at).toLocaleTimeString("fr-CA", { timeZone: "America/Toronto" }) : "bougies importées"}</small><strong>${now.t}</strong><p>${now.s}</p></div>
    <div class="an-n"><b>${anStage(r)}<span>/6</span></b><small>${r.zone ? (r.dir === 1 ? "achats" : "ventes") : "aucun sens"}</small></div></section>`;
}
/* redessine sans gêner : jamais pendant que tu écris, mais dès que tu as fini */
const anTyping = () => { const a = document.activeElement; return !!(a && a.closest && a.closest("#view") && /TEXTAREA|INPUT/.test(a.tagName) && !/radio|checkbox/.test(a.type)); };
function anPaint() {
  if (!AN_MK[current()]) return;
  if (anTyping()) { AN.late = true; return; }
  AN.late = false;
  if (current() !== "analyse") { softRender(); return; }
  const y = window.scrollY; render(); window.scrollTo(0, y);
}
document.addEventListener("focusout", () => setTimeout(() => { if (AN.late && !anTyping()) anPaint(); }, 600));
/* redessine la page autour du graphique : s'il n'a pas changé, il reste en place avec son zoom */
function swapAround(a, b, ka, kb) {
  const ca = [...a.children].find((c) => c === ka || c.contains(ka)), cb = [...b.children].find((c) => c === kb || c.contains(kb));
  [...a.childNodes].forEach((c) => { if (c !== ca) c.remove(); });
  let past = false;
  [...b.childNodes].forEach((c) => { if (c === cb) past = true; else if (past) a.appendChild(c); else a.insertBefore(c, ca); });
  if (ca !== ka) swapAround(ca, cb, ka, kb);
}
function softRender() {
  const v = document.getElementById("view"), y = window.scrollY, t = document.createElement("div"), ae = document.activeElement;
  const f = ae && v.contains(ae) && ae.name ? `[name="${ae.name}"]${ae.type === "radio" ? `[value="${CSS.escape(ae.value)}"]` : ""}` : null, sx = [...v.querySelectorAll(".mts")].map((s) => s.scrollLeft);
  t.innerHTML = PAGES[current()]();
  const a = v.querySelector(".an-c"), b = t.querySelector(".an-c");
  v.classList.remove("enter");
  if (a && b && a.dataset.key === b.dataset.key) swapAround(v, t, a, b); else v.replaceChildren(...t.childNodes);
  BINDS[current()](v); updateTimeline();
  const e = f && v.querySelector(f);
  v.querySelectorAll(".mts").forEach((s, i) => { const on = s.querySelector(".on"); s.scrollLeft = sx[i] || 0; if (on && (on.offsetLeft < sx || on.offsetLeft + on.offsetWidth > sx + s.clientWidth)) s.scrollLeft = on.offsetLeft - 16; });
  if (e) e.focus({ preventScroll: true });
  window.scrollTo(0, y);
}

/* le graphique d'un marché : mêmes unités, mêmes bougies et même prix en direct sur les trois pages */
const anFibHere = (r) => { const q = current() === "preparation" && !P.app ? prepAsRead(r) : r; return q && q.zone ? anFib(q) : ""; };
function anCard(m) {
  const r = AN.res[m], can = anCan(m), here = current() === "analyse", tv = !r || AN.tf === "TV", tf = r && !tv ? anTf(r) : null, busy = AN.busy[m] || (can && !r && !AN.err[m]);
  const key = tv ? `${m}|TV` : [m, tf, +r.at, current() === "preparation" ? (P.app ? "app" : prepKey(getPrep(P.date, m))) : ""].join("|");
  return `<section class="card an-c" data-key="${esc(key)}">
      ${r ? `<div class="an-bar"><div class="seg wrap an-tf" role="group" aria-label="Unité de temps">${[...(r.data.D ? ["D"] : []), "H4", "H1", "M30", "M15", "TV"].map((k) => `<button type="button" data-atf="${k}" class="${(tv ? "TV" : tf) === k ? "on" : ""}" aria-pressed="${(tv ? "TV" : tf) === k}">${k === "TV" ? "TradingView" : k === "D" ? "Daily" : k}</button>`).join("")}</div>${here ? "" : `<b class="an-m">${esc(m)}</b>`}</div>` : ""}
      ${tv ? tvChart(m, "240", 460) : `<div id="anChart" class="an-chart"></div>`}
      ${r ? anFibHere(r) : ""}
      ${AN.err[m] && !here ? `<p class="note k-bad">Lecture impossible : ${esc(AN.err[m])} <button type="button" class="btn ghost" data-retry>Réessayer</button></p>` : ""}
      ${fxApprox(r) ? `<p class="note k-warn">Lecture approchée : elle s'appuie sur des bougies du week-end (dimanche 17 h à 19 h, ou vendredi après 16 h) que Deriv ne donne pas. Si TradingView montre autre chose, c'est TradingView qui a raison.</p>` : ""}
      <p class="note an-src">${r ? `Dernière bougie M15 clôturée : ${anHr(r.lastBar)}. ` : busy ? "Lecture des bougies… " : ""}${isLive(m) ? esc(liveNote(m)) : can ? "Bougies importées par toi : pense à les mettre à jour." : `Pas de lecture automatique pour ${esc(m)}. Lis-le sur ce graphique, ou importe tes bougies ${here ? "plus bas" : "dans l'Analyse"}.`}</p>
    </section>`;
}
function bindCard(view, m) {
  const c = view.querySelector(".an-c"), r = AN.res[m];
  if (!c) return;
  if (!c.dataset.bound) {
    c.dataset.bound = "1";
    c.addEventListener("click", (e) => {
      const b = e.target.closest("[data-atf], [data-retry]"); if (!b) return;
      if (b.dataset.atf) AN.tf = b.dataset.atf; else { delete AN.err[anHere()]; anRead(anHere()); }
      anPaint();
    });
  }
  const box = c.querySelector("#anChart");
  if (r && box && !box.firstChild) anMount(r, anTf(r));
  setTimeout(anAuto, 0);
}

/* ═════════ page ═════════ */
function anTile(x) {
  const m = x.id, r = AN.res[m], n = r ? anStage(r) : 0;
  const st = AN.busy[m] ? "Lecture…" : AN.err[m] ? "Indisponible" : r && !x.prio && m !== A.market && anOld(m) ? "À relire" : r ? (r.zone ? `${n}/6 · ${r.dir === 1 ? "achats" : "ventes"}` : r.con ? "Contre le Daily" : "Je passe") : anCan(m) ? "À lire" : "Graphique";
  return `<button data-am="${esc(m)}" class="mt ${A.market === m ? "on" : ""} ${r && r.zone ? (r.dir === 1 ? "up" : "dn") : ""}" aria-pressed="${A.market === m}"><b>${esc(m)}${saOn(m) ? `<span class="sa-d" title="Alertes d'étape activées"></span>` : ""}${r && r.zone ? `<i>${r.dir === 1 ? "▲" : "▼"}</i>` : ""}</b><small>${st}</small><span class="mt-p">${AN_STEPS.map((_, i) => `<u class="${i < n ? "f" : ""}"></u>`).join("")}</span></button>`;
}
/* mes marchés, puis mes synthétiques ; le samedi, les synthétiques d'abord */
function anRows() {
  const row = (t, L) => `<div class="mts-t">${t}</div><div class="mts">${L.map(anTile).join("")}</div>`;
  const a = row("Marchés", MK.filter((m) => !m.synth).sort((x, y) => !!y.prio - !!x.prio || !!y.auto - !!x.auto || !!x.ref - !!y.ref)), b = row("Indices synthétiques Deriv", MK.filter((m) => m.synth));
  return torontoNow().wd === 6 ? b + a : a + b;
}
const anDet = (id, t, h) => `<details class="card" data-det="${id}" ${AN.open[id] ? "open" : ""}><summary>${t}</summary>${h}</details>`;
function pageAnalyse() {
  const m = A.market, r = AN.res[m], can = anCan(m), live = isLive(m), gold = m === "XAUUSD", csv = !live || gold, cs = csv ? csvStatus(m) : [];
  const now = r && anNow(r, m);
  const zOn = DB.get("zoneAlertOn", false), zOk = zOn && notifPerm() === "granted";
  return `
  ${pageHead("Analyse", "Où en est ma séquence ?", "L'application lit les bougies avec ta stratégie. Toi, tu décides.", `<div class="actions"><button class="btn ghost" id="anGo" ${can && !AN.busy[m] ? "" : "disabled"}>${svg("refresh")}<span>${AN.busy[m] ? "Lecture…" : "Relire"}</span></button></div>`)}
  ${anRows()}
  <div class="poi"><div><b>Aujourd'hui, je trade</b><small>${poiDay() ? "Choix du jour. Demain, l'application reprend mes règles." : "Mon choix dans Mes règles. Je peux changer pour aujourd'hui."}</small></div><div class="seg" role="group" aria-label="Ce que je trade aujourd'hui">${[["FVG", "FVG"], ["OB", "OB"], ["both", "Les deux"]].map(([k, l]) => `<button type="button" data-poi="${k}" class="${poiKey(RULE.poi) === k ? "on" : ""}" aria-pressed="${poiKey(RULE.poi) === k}">${l}</button>`).join("")}</div></div>
  ${AN.err[m] ? `<div class="rule" style="margin-bottom:16px">${svg("warn", "ic")}<div><b>Lecture impossible.</b> ${esc(AN.err[m])}</div></div>` : ""}
  ${r ? `${anDay(r, m)}
  ${svLive(r) || prOpen(m).length ? prHtml(r) + svHtml(r) + anNowHtml(r, m) + mvHtml(r, m) : anNowHtml(r, m) + mvHtml(r, m) + prHtml(r) + svHtml(r)}` : ""}
  <div class="${r ? "anw" : ""}">
    ${anCard(m)}
    ${r ? `<section class="card an-s"><h2>Ma séquence</h2>${posHtml(r)}${anPath(r)}${anMarks(r)}${anZones(r)}
      ${saHtml(m)}
      <div class="actions"><a class="btn ${now.k === "go" ? "red" : ""}" href="#checklist">Ouvrir ma checklist</a><a class="btn ghost" href="#preparation">Ma journée</a></div></section>` : ""}
  </div>
  <div class="grid calt">
    ${r ? anDet("hist", "Ce qui s'est passé depuis 24 h", `<div id="anHist">${hiHtml(m)}</div>`) : ""}
    ${r ? anDet("cmp", "Ma préparation contre l'application", `<div class="tbl-wrap">${compareRows(r)}</div>`) : ""}
    ${anDet("zone", `M'alerter quand le prix touche ma zone${zOk ? " · activé" : ""}`, `<p class="note">Autour de tes sessions, l'application relit tes marchés toutes les 10 minutes. Garde la page ouverte. Ce n'est pas un signal.</p>${zOn && !zOk ? `<p class="k-bad">Notifications bloquées par ce navigateur : tu verras seulement un message dans la page.</p>` : ""}<div class="actions"><button class="btn ${zOn ? "red" : "ghost"}" id="zoneAlert">${zOn ? "Désactiver" : "Activer"}</button></div>`)}
    ${csv ? anDet("csv", `Importer mes bougies · ${esc(m)}`, `<div class="csv-stat">${cs.map((x) => `<div class="chip ${x.count >= 30 ? "ok" : "red"}">${x.n} : ${x.count ? x.count + " bougies · " + new Date(x.last).toLocaleDateString("fr-CA") : "aucune"}</div>`).join("")}</div>
      <div class="fields" style="margin-top:12px"><div class="field"><span>Unité de ces bougies</span><div class="seg">${TFS.map(([k, n]) => `<button type="button" data-tf="${k}" class="${A.tf === k ? "on" : ""}">${n}</button>`).join("")}</div></div>
      <label class="field"><span>Colle le CSV (time, open, high, low, close)</span><textarea id="csvTxt" rows="5" placeholder="time,open,high,low,close"></textarea></label>
      <div class="actions"><button class="btn" id="csvSave">Enregistrer ces bougies ${A.tf}</button><label class="btn ghost">Choisir un fichier<input type="file" accept=".csv,text/csv,text/plain" id="csvFile" hidden></label></div>
      <p class="note">Dans TradingView : <b>Exporter les données du graphique</b>, une fois par unité (H4, H1, M15 ; le M30 est calculé).</p></div>`) : ""}
    ${anDet("val", "Puis-je me fier à cette lecture ?", `${validationHtml()}<ul class="clean" style="margin-top:12px"><li>L'application lit des bougies : elle ne voit pas le contexte et ne donne jamais de probabilité de gain.</li><li>Si l'écart avec toi est trop grand, on corrige l'application, jamais ta stratégie.</li></ul>`)}
  </div>`;
}
PAGES.analyse = pageAnalyse;

BINDS.analyse = (view) => {
  const all = (s, f) => view.querySelectorAll(s).forEach(f);
  all("[data-am]", (b) => b.addEventListener("click", () => { A.market = b.dataset.am; AN.tf = null; delete AN.err[A.market]; anPaint(); if (anOld(A.market)) anRead(A.market); }));
  all("[data-poi]", (b) => b.addEventListener("click", () => { poiSet(b.dataset.poi); }));
  all("[data-det]", (d) => d.addEventListener("toggle", () => { AN.open[d.dataset.det] = d.open; if (d.dataset.det === "hist" && d.open) hiRun(A.market); }));
  all("[data-az]", (b) => b.addEventListener("click", () => {
    const p = { ...DB.get("zonePick", {}) }, m = A.market; if (b.dataset.az) p[m] = b.dataset.az; else p[m] = "";
    DB.set("zonePick", p); toast(b.dataset.az ? "Je suis cette zone." : "Retour au choix automatique."); AN.tf = null; anRead(m);
  }));
  if (AN.open.hist) hiRun(A.market);
  all("[data-tf]", (b) => b.addEventListener("click", () => { A.tf = b.dataset.tf; anPaint(); }));
  view.querySelector("#anGo").addEventListener("click", () => { Object.keys(ONCE).forEach((k) => delete ONCE[k]); anRead(A.market); });
  view.querySelector("#zoneAlert").addEventListener("click", async () => {
    const on = !DB.get("zoneAlertOn", false);
    if (on && notifPerm() === "default") { try { await Notification.requestPermission(); } catch (e) { /* refusé */ } }
    DB.set("zoneAlertOn", on); toast(on ? "Alerte de zone activée, page ouverte." : "Alerte de zone désactivée.");
    if (on) zoneWatch();
    anPaint();
  });
  const saveCsv = (txt) => {
    const bars = parseCSV(txt), m = A.market;
    if (bars.length < 30) { toast(`Seulement ${bars.length} bougie(s) lue(s) : il en faut au moins 30.`); return; }
    const a = DB.get("csv", {}); a[m] = a[m] || {}; a[m][A.tf] = bars.slice(-600);
    if (DB.set("csv", a)) { toast(`${bars.length} bougies ${A.tf} enregistrées pour ${m}.`); delete AN.res[m]; render(); anRead(m); }
  };
  const sv = view.querySelector("#csvSave"); sv && sv.addEventListener("click", () => saveCsv(view.querySelector("#csvTxt").value));
  const cf = view.querySelector("#csvFile"); cf && cf.addEventListener("change", async () => { if (cf.files[0]) saveCsv(await cf.files[0].text()); });
  bindCard(view, A.market);
};
document.addEventListener("juv:ready", () => {
  setInterval(() => { if (AN.late) anPaint(); anAuto(); }, 5000); setInterval(anTick, 10000);
  // un onglet en arrière-plan est mis en pause : au retour, on relit tout de suite
  const back = () => { if (!document.hidden) { anAuto(); anTick(); } };
  document.addEventListener("visibilitychange", back); window.addEventListener("focus", back);
});
