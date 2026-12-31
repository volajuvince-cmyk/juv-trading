/* Module A — Préparation de journée (phase 4) : Juvince remplit, la plateforme présente proprement, dans l'ordre de sa séquence */
"use strict";

const P = { date: null, market: null, app: false }; // app : montrer la lecture de l'application au lieu de mon plan
const PREP_FIELDS = ["fvgDir", "zoneTf", "zTop", "zBot", "fibH", "fibB", "distZone", "m15", "conf", "biasD"];

function prepMarketsFor(date) {
  const wd = weekdayOf(date);
  const list = MK.filter((m) => m.days.includes(wd)).map((m) => m.id);
  return list.length ? { list, plan: true } : { list: MARKETS.filter((m) => !mkOf(m).synth), plan: false };
}
const getPrep = (date, m) => { const { _t, ...p } = ((DB.get("prep", {})[date] || {})[m]) || {}; return p; };
function setPrep(date, m, v) { const all = DB.get("prep", {}); all[date] = all[date] || {}; all[date][m] = Object.assign({}, v, { _t: Date.now() }); DB.set("prep", all); }
const num = (v) => { const x = parseFloat(String(v == null ? "" : v).replace(",", ".")); return isNaN(x) ? null : x; };

/* mon biais journalier : 1 achats, -1 ventes, 0 neutre, null pas encore noté */
const prepBias = (p) => (p.biasD ? bNum(p.biasD) : null);
const prepCon = (p) => { const b = prepBias(p), d = prepTrend(p); return !!(b && d && b !== d); };
/* tendance du jour : ma FVG décide (1 achats, -1 ventes, 0 aucune, null pas encore noté). Anciennes préparations : le biais H4 */
const prepTrend = (p) => (p.fvgDir ? (p.fvgDir === "Haussière" ? 1 : p.fvgDir === "Baissière" ? -1 : 0) : p.hasFvg === "Non" ? 0 : p.biasH4 === "Haussier" ? 1 : p.biasH4 === "Baissier" ? -1 : null);
/* premium ou discount : calculé si le Fibonacci est rempli, sinon le choix fait à la main */
function prepFib(p) {
  const hi = num(p.fibH), lo = num(p.fibB), top = num(p.zTop), bot = num(p.zBot), eq = hi != null && lo != null && hi !== lo ? (hi + lo) / 2 : null;
  const side = eq != null && top != null && bot != null ? ((top + bot) / 2 >= eq ? "Premium" : "Discount") : p.pos || null, d = prepTrend(p);
  return { eq, side, calc: eq != null && top != null && bot != null, ok: side && d ? side === (d === 1 ? "Discount" : "Premium") : null };
}
/* où en est ma journée sur ce marché : les mêmes 6 étapes que l'Analyse */
const prepRank = (p) => Math.max(0, M15_STATES.indexOf(p.m15));
function prepStage(p) { const d = prepTrend(p), f = prepFib(p); return !d ? 0 : !f.ok ? 1 : 2 + prepRank(p); }
function prepNow(p, m) {
  const d = prepTrend(p), f = prepFib(p), k = prepRank(p), want = d === 1 ? "achats" : "ventes";
  const b = prepBias(p), bw = b ? anGo(b) : "";
  if (b == null && !k) return { k: "wait", t: "Je commence par le Daily", s: `Je note mon biais journalier. Je cherche ensuite une ${zMot()} dans le même sens.` };
  if (prepCon(p)) return { k: "stop", t: "Je passe, c'est contre la tendance", s: `Ma ${zMot()} demande des ${want}, mais mon biais journalier est ${anBT(b)}. J'attends une ${zMot()} pour des ${bw}.` };
  if (d == null) return { k: "wait", t: b ? `Je cherche une ${zMot()} pour des ${bw}` : `Je cherche ma ${zMot()}`, s: "Je regarde en H4. S'il n'y en a pas de valable, je regarde en H1." };
  if (d === 0) return { k: "stop", t: "Je passe", s: `Pas de FVG ${zNo()} : ${m} n'est pas négociable pour moi aujourd'hui.` };
  if (f.ok === false) return { k: "stop", t: "Je passe", s: `Ma ${zMot()} ${d === 1 ? "haussière est en premium" : "baissière est en discount"} : elle n'est pas valable.` };
  if (!f.side) return { k: "wait", t: "Je trace mon Fibonacci", s: `Ma ${zMot()} doit être en ${d === 1 ? "discount, sous" : "premium, au-dessus de"} 50 %.` };
  if (k === 0) return { k: "wait", t: `J'attends le prix pour des ${want}`, s: `Je ne fais rien tant qu'il n'est pas dans ma ${zMot()}.` };
  if (k === 1) return { k: "wait", t: "J'attends la prise de liquidité", s: `Le prix est dans ma ${zMot()}. Je passe en ${ltfT("et")}.` };
  if (k === 2) return { k: "wait", t: "Je trace la FVG contraire", s: "S'il n'y en a pas, je prends le breaker." };
  if (k === 3) return { k: "live", t: "J'attends la clôture", s: `Une bougie ${ltfT()} doit clôturer au-delà. Une mèche ne compte pas.` };
  return { k: "go", t: "Ma confirmation est là", s: "Je passe par ma checklist avant tout." };
}
/* mon plan, dessiné sur le graphique en direct */
const prepKey = (p) => ["fvgDir", "zoneTf", "zTop", "zBot", "fibH", "fibB"].map((k) => p[k] || "").join("/");
const prepTf = (p) => (prepRank(p) >= 1 ? "M15" : ["H4", "H1"].includes(p.zoneTf) ? p.zoneTf : "H4");
/* mon plan sous la même forme qu'une lecture, pour la règle du Fibonacci */
function prepAsRead(r) {
  const p = getPrep(P.date, r.m), f = prepFib(p), d = prepTrend(p), a = num(p.zTop), b = num(p.zBot);
  if (f.eq == null || a == null || b == null || !d) return null;
  return { m: r.m, dir: d, px: r.px, dec: r.dec, zone: { top: Math.max(a, b), bot: Math.min(a, b), side: f.side }, leg: { hi: Math.max(num(p.fibH), num(p.fibB)), lo: Math.min(num(p.fibH), num(p.fibB)), eq: f.eq } };
}
function prepShapes(r, tf, B) {
  const p = getPrep(P.date, r.m), d = prepTrend(p), a = num(p.zTop), b = num(p.zBot), fib = prepFib(p), f = anF(r), S = { boxes: [], lines: [], dots: [], prices: [r.px] };
  const near = (v) => v != null && Math.abs(v - r.px) < 0.25 * r.px; // une faute de frappe ne doit pas écraser le graphique
  let i = Math.max(0, B.length - 60);
  if (near(a) && near(b)) {
    const top = Math.max(a, b), bot = Math.min(a, b), T = r.data[p.zoneTf === "H1" ? "H1" : "H4"], g = fvgList(T).filter((x) => x.dir === d && x.top > bot && x.bot < top).pop(); // la même FVG retrouvée dans les bougies : la zone part de là
    if (g) i = anIdx(B, T[g.iEnd - 1].t);
    S.boxes.push({ i, top, bot, c: d === 1 ? TR_COL.up : d === -1 ? TR_COL.dn : TR_COL.liq, n: `Ma ${zMot()}${p.zoneTf ? " " + p.zoneTf : ""}` }); S.prices.push(top, bot);
  }
  if ((tf === "H4" || tf === "H1") && fib.eq != null) [[fib.eq, `50 % · ${f(fib.eq)}`, "#e4e4e7"], [num(p.fibH), "Haut du mouvement", TR_COL.liq], [num(p.fibB), "Bas du mouvement", TR_COL.liq]].forEach(([v, n, c]) => { if (!near(v)) return; S.lines.push({ i: Math.max(0, i - 20), p: v, n, c, d: v !== fib.eq }); S.prices.push(v); });
  return S;
}

/* puis-je trader ce jour-là ? */
function prepDay() {
  const d = P.date, now = d === isoToday(), q = dayQuality(d), wd = weekdayOf(d), dr = dayRule(d), evs = eventsOn(d).sort((a, b) => a.time.localeCompare(b.time)), plan = !!MARCHES[wd];
  const s = q.k === "bad" ? ["stop", now ? "Pas de trade aujourd'hui" : "Pas de trade ce jour-là", "Je peux préparer pour m'entraîner."] : !plan ? ["wait", wd === 0 ? "Jour de préparation" : "Jour de repos", "Ce n'est pas un jour de trading de mon plan."]
    : dr.k === "stop" ? ["stop", "Journée fermée", dr.losses >= PLAN.losses ? `${rN(PLAN.losses, "perte")} : je reviens demain.` : `${rN(PLAN.trades, "trade")} pris : c'est mon maximum.`] : q.k === "warn" ? ["live", "Prudence", "Je trade moins, et seulement si tout est propre."] : ["go", now ? "Je peux trader" : "Bon jour pour trader", `Mes sessions : ${SESSIONS.map((x) => `${hh(x.a)}–${hh(x.b)}`).join(", ")}.`];
  return `<section class="card pd n-${s[0]}"><div class="pd-h"><span class="pd-i">${svg({ stop: "stop", go: "tick", live: "warn" }[s[0]] || "wait")}</span><div><small>${esc(dateFr(d))}</small><strong>${s[1]}</strong><p>${s[2]}</p></div>
      ${viRing(dr.n, PLAN.trades, `trades · ${dr.acc.toLowerCase()}`)}</div>
    ${q.reasons.length ? `<div class="chips">${q.reasons.map((r) => `<span class="chip ${r.k === "bad" ? "red" : "gold"}" title="${esc(r.t)}">${esc(r.s || r.t)}</span>`).join("")}</div>` : ""}
    ${dayLine(d, evs)}
    <p class="note pd-e">${evs.length ? `${evs.map((e) => `<b>${esc(e.time || "?")}</b> ${esc(e.title)}`).join(" · ")}. ` : "Aucune annonce importante connue. "}<a href="#calendrier" class="lnk">Calendrier</a></p></section>`;
}
function prepTile(m) {
  const p = getPrep(P.date, m), d = prepTrend(p), n = prepStage(p), con = prepCon(p), bad = d === 0 || con || prepFib(p).ok === false;
  return viTile({ m, attr: "data-market", on: P.market === m, d: bad ? 0 : d, st: con ? "Contre le Daily" : bad ? "Je passe" : d ? `${n}/6 · ${d === 1 ? "achats" : "ventes"}` : "À préparer", n: bad ? 0 : n, tot: AN_STEPS.length });
}

function pagePrep() {
  if (!P.date) P.date = isoToday();
  const mk = prepMarketsFor(P.date);
  if (!P.market || !mk.list.includes(P.market)) P.market = mk.list[0];
  const m = P.market, p = getPrep(P.date, m), fib = prepFib(p), now = prepNow(p, m), today = isoToday(), tomorrow = isoToday(1);
  const radios = (name, opts, cur, cls = "seg wrap") => `<div class="${cls}">${withCur(opts, cur).map((o) => `<label class="seg-opt"><input type="radio" name="${name}" value="${esc(o)}" ${cur === o ? "checked" : ""}><span>${esc(name === "m15" ? o.replace("ma FVG", `ma ${zMot()}`) : o)}</span></label>`).join("")}</div>`;
  const inp = (name, l) => `<label class="field"><span>${l}</span><input type="number" step="any" inputmode="decimal" name="${name}" value="${esc(p[name] == null ? "" : p[name])}" placeholder="prix"></label>`;
  const wkp = getWeek(mondayOf(P.date), m), canWk = !!(weekZone(wkp).z), can = anCan(m), cur = !p.biasD ? "D" : prepTrend(p) == null || (prepTrend(p) && (num(p.zTop) == null || num(p.zBot) == null)) ? 1 : !fib.side ? 2 : 3,
    pk = (n) => `ps|${P.date}|${m}|${n}`, isO = (n) => AN.open[pk(n)] ?? n === cur,
    step = (n, t, on, h, val) => `<details class="ps ${on ? "ok" : ""} ${n === cur ? "cur" : ""}" data-ps="${esc(pk(n))}" ${isO(n) ? "open" : ""}><summary><i>${on ? "✓" : n}</i><b>${t}</b>${val ? `<em>${esc(val)}</em>` : ""}</summary><div class="fields">${h}</div></details>`;
  const k = prepRank(p);
  return `
  ${pageHead("Préparation", "Ma journée", "Je prépare avant ma session, puis j'attends ma confirmation.",
    `<div class="actions"><div class="seg"><button type="button" data-date="${today}" class="${P.date === today ? "on" : ""}">Aujourd'hui</button><button type="button" data-date="${tomorrow}" class="${P.date === tomorrow ? "on" : ""}">Demain</button></div><input type="date" class="date-in" id="prepDate" aria-label="Choisir un autre jour" value="${P.date}"></div>`)}
  ${prepDay()}
  <div class="mts ${mk.list.length < 4 ? "few" : ""}">${mk.list.map(prepTile).join("")}</div>
  <div class="anw pw">
    <div class="pw-l">
      ${can ? `<div class="seg pw-s" role="group" aria-label="Dessin affiché"><button type="button" data-papp="0" class="${P.app ? "" : "on"}" aria-pressed="${!P.app}">Mon plan</button><button type="button" data-papp="1" class="${P.app ? "on" : ""}" aria-pressed="${P.app}">Lecture de l'application</button></div>` : ""}
      ${anCard(m)}
      ${weekReminder(P.date, m)}
    </div>
    <section class="card pf">
      <div class="pf-n n-${now.k}"><div class="pf-t"><div><small>${esc(mkOf(m).nom)}</small><strong>${now.t}</strong></div>${viRing(prepStage(p), 6, "étapes")}</div><p>${now.s}</p>${now.k === "go" ? '<a class="btn red" href="#checklist">Ouvrir ma checklist</a>' : ""}</div>
      ${canWk || can ? `<div class="actions pf-a">${canWk ? `<button type="button" class="btn ghost" id="fromWeek">Reprendre ma semaine</button>` : ""}${can ? `<button type="button" class="btn ghost" id="prefill" ${P.date === today ? "" : "disabled title=\"Seulement pour aujourd'hui\""}>Remplir avec l'Analyse</button>` : ""}</div>` : ""}
      ${p._prefill ? `<p class="note k-warn">Rempli avec l'Analyse : vérifie chaque case.</p>` : ""}
      <form id="prepForm" autocomplete="off">
        ${step("D", "Mon biais journalier", !!p.biasD, `${radios("biasD", ["Haussier", "Baissier", "Neutre"], p.biasD)}
          <p class="pf-f ${prepCon(p) ? "k-bad" : prepBias(p) ? "k-ok" : ""}">${prepCon(p) ? `Ma ${zMot()} va contre lui : je passe.` : prepBias(p) ? `Je cherche seulement des ${anGo(prepBias(p))}.` : p.biasD ? "Le Daily n'a pas de sens clair : je suis plus exigeant." : "Le sens du marché en Daily. Je ne trade pas contre lui."}</p>`, p.biasD)}
        ${step(1, `Ma ${zMot()}`, prepTrend(p) != null, `${radios("fvgDir", ["Haussière", "Baissière", "Aucune"], p.fvgDir)}
          ${radios("zoneTf", ["H4", "H1"], p.zoneTf)}
          <div class="row2">${inp("zBot", "Bas")}${inp("zTop", "Haut")}</div>`, p.fvgDir && [p.fvgDir, p.fvgDir !== "Aucune" && p.zoneTf].filter(Boolean).join(" · "))}
        ${step(2, "Fibonacci", fib.ok === true, `<div class="row2">${inp("fibB", "Bas du mouvement")}${inp("fibH", "Haut du mouvement")}</div>
          ${fib.calc ? "" : `<div class="field"><span>Ou je le lis sur mon graphique</span>${radios("pos", ["Premium", "Discount"], p.pos)}</div>`}
          <p class="pf-f ${fib.ok === false ? "k-bad" : fib.ok ? "k-ok" : ""}">${fib.eq != null ? `50 % à ${fmtNum(fib.eq, 5)}. ` : ""}${fib.side ? `Ma ${zMot()} est en ${fib.side.toLowerCase()}${fib.ok ? " : valable." : fib.ok === false ? " : je passe." : "."}` : "Baissière en premium, haussière en discount."}</p>`, fib.side)}
        ${step(3, `Ma confirmation · ${ltfT()}`, k === 4, `${radios("m15", M15_STATES, p.m15, "pl")}
          <div class="field"><span>J'attends la cassure de</span>${radios("conf", CONFS.filter((c) => RULE.confs.includes(c) || c === p.conf), p.conf)}</div>`, k === 4 ? "Clôture faite" : "")}
        <details data-det="prepx" ${AN.open.prepx ? "open" : ""}><summary>Facultatif</summary><div class="fields">
          <div class="field"><span>Le prix par rapport à ma FVG</span>${radios("distZone", ["En cours", "Proche", "Sur la zone"], p.distZone)}</div></div></details>
      </form>
      <p class="note" id="prepSaved">Enregistré automatiquement.</p>
    </section>
  </div>`;
}

/* après une saisie : on attend que le clic en cours soit fini avant de redessiner */
let ptrOn = false;
document.addEventListener("pointerdown", () => { ptrOn = true; }, true);
["pointerup", "pointercancel"].forEach((e) => document.addEventListener(e, () => { ptrOn = false; }, true));
const afterClick = (f) => (ptrOn ? document.addEventListener("pointerup", () => setTimeout(f, 0), { once: true }) : setTimeout(f, 0));

BINDS.preparation = (view) => {
  const q = (s) => view.querySelector(s), all = (s, f) => view.querySelectorAll(s).forEach(f), go = (d) => { P.date = d; P.market = null; AN.tf = null; render(); };
  bindCard(view, P.market);
  all("[data-date]", (b) => b.addEventListener("click", () => go(b.dataset.date)));
  q("#prepDate").addEventListener("change", (e) => { if (e.target.value) go(e.target.value); });
  all("[data-market]", (b) => b.addEventListener("click", () => { P.market = b.dataset.market; AN.tf = null; viSwap(); softRender(); }));
  all("[data-papp]", (b) => b.addEventListener("click", () => { P.app = b.dataset.papp === "1"; softRender(); }));
  all("details[data-det]", (d) => d.addEventListener("toggle", () => { AN.open[d.dataset.det] = d.open; }));
  const fill = (auto, p) => { let n = 0; Object.entries(auto).forEach(([k, x]) => { if (x != null && x !== "" && (p[k] == null || p[k] === "")) { p[k] = String(x); n++; } }); return n; };
  const fw = q("#fromWeek");
  fw && fw.addEventListener("click", () => {
    const w = getWeek(mondayOf(P.date), P.market), wz = weekZone(w), z = wz.z || {}, p = Object.assign({}, getPrep(P.date, P.market));
    const n = fill({ fvgDir: wz.d === 1 ? "Haussière" : wz.d === -1 ? "Baissière" : undefined, zoneTf: wz.k, zTop: num(z.top), zBot: num(z.bot), pos: ["Premium", "Discount"].includes(z.pos) ? z.pos : undefined, biasD: (w.D || {}).biais }, p);
    setPrep(P.date, P.market, p); toast(n ? `${n} case(s) reprises de ta semaine.` : "Tout était déjà rempli."); softRender();
  });
  // pré-remplissage : seules les cases vides sont remplies, tu gardes le dernier mot
  const pf = q("#prefill");
  pf && pf.addEventListener("click", async () => {
    const date = P.date, m = P.market;
    pf.disabled = true; pf.textContent = "Lecture en cours…";
    try {
      const r = await anGet(m), d = r.dec, rd = (x) => (x == null ? undefined : String(+x.toFixed(d))), z = r.zone, p = Object.assign({}, getPrep(date, m));
      const n = fill({ fvgDir: r.dir === 1 ? "Haussière" : r.dir === -1 ? "Baissière" : "Aucune", zoneTf: r.zTf, zTop: z ? rd(z.top) : undefined, zBot: z ? rd(z.bot) : undefined, fibH: z ? rd(r.leg.hi) : undefined, fibB: z ? rd(r.leg.lo) : undefined, distZone: r.where, m15: z ? r.m15State : undefined, conf: r.conf, biasD: r.live ? bTxt(r.bias) : undefined }, p);
      p._prefill = true; setPrep(date, m, p);
      toast(n ? `${n} case(s) remplies. Vérifie-les sur ton graphique.` : "Tout était déjà rempli.", 5000);
    } catch (e) { toast("Remplissage impossible : " + (e.message || e)); }
    if (current() === "preparation") softRender();
  });
  all("[data-ps] > summary", (x) => x.addEventListener("click", () => { const d = x.parentElement; AN.open[d.dataset.ps] = !d.open; }));
  const f = q("#prepForm"), date = P.date, market = P.market;
  let tmr = null;
  const save = () => {
    clearTimeout(tmr);
    const v = {}, old = getPrep(date, market);
    for (const [k, val] of new FormData(f).entries()) if (val !== "") v[k] = val;
    // les cases sans champ à l'écran (ancienne stratégie, choix premium / discount remplacé par le calcul) gardent leur valeur
    Object.entries(old).forEach(([k, x]) => { if (!(k in v) && (!PREP_FIELDS.includes(k))) v[k] = x; });
    setPrep(date, market, v);
    const s = q("#prepSaved"); if (s) s.textContent = "Enregistré ✓";
  };
  f.addEventListener("submit", (e) => e.preventDefault());
  f.addEventListener("change", () => { save(); afterClick(() => { if (current() === "preparation" && document.body.contains(f)) softRender(); }); });
  f.addEventListener("input", (e) => { if (e.target.type !== "radio") { clearTimeout(tmr); tmr = setTimeout(save, 400); } });
};
PAGES.preparation = pagePrep;
