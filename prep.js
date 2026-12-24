/* Module A — Préparation de journée (phase 4) : Juvince remplit, la plateforme présente proprement, dans l'ordre de sa séquence */
"use strict";

const P = { date: null, market: null };
const PREP_FIELDS = ["fvgDir", "zoneTf", "zTop", "zBot", "fibH", "fibB", "distZone", "m15", "conf", "biasD"];

function prepMarketsFor(date) {
  const wd = weekdayOf(date);
  const list = MK.filter((m) => m.days.includes(wd)).map((m) => m.id);
  return list.length ? { list, plan: true } : { list: MARKETS.filter((m) => !mkOf(m).synth), plan: false };
}
const getPrep = (date, m) => { const { _t, ...p } = ((DB.get("prep", {})[date] || {})[m]) || {}; return p; };
function setPrep(date, m, v) { const all = DB.get("prep", {}); all[date] = all[date] || {}; all[date][m] = Object.assign({}, v, { _t: Date.now() }); DB.set("prep", all); }
const num = (v) => { const x = parseFloat(String(v == null ? "" : v).replace(",", ".")); return isNaN(x) ? null : x; };

/* tendance du jour : ma FVG décide (1 achats, -1 ventes, 0 aucune, null pas encore noté). Anciennes préparations : le biais H4 */
const prepTrend = (p) => (p.fvgDir ? (p.fvgDir === "Haussière" ? 1 : p.fvgDir === "Baissière" ? -1 : 0) : p.hasFvg === "Non" ? 0 : p.biasH4 === "Haussier" ? 1 : p.biasH4 === "Baissier" ? -1 : null);
/* premium ou discount : calculé si le Fibonacci est rempli, sinon le choix fait à la main */
function prepFib(p) {
  const hi = num(p.fibH), lo = num(p.fibB), top = num(p.zTop), bot = num(p.zBot), eq = hi != null && lo != null && hi !== lo ? (hi + lo) / 2 : null;
  const side = eq != null && top != null && bot != null ? ((top + bot) / 2 >= eq ? "Premium" : "Discount") : p.pos || null, d = prepTrend(p);
  return { eq, side, calc: eq != null && top != null && bot != null, ok: side && d ? side === (d === 1 ? "Discount" : "Premium") : null };
}
function prepView(p) {
  const d = prepTrend(p), fib = prepFib(p);
  let verdict = null;
  if (d === 0) verdict = { k: "stop", t: "Pas de FVG en H4 ni en H1 : ce marché n'est pas négociable pour toi aujourd'hui." };
  else if (fib.ok === false) verdict = { k: "stop", t: `FVG ${d === 1 ? "haussière en premium" : "baissière en discount"} : elle n'est pas valide. Passe à autre chose.` };
  else if (p.m15 === "Cassure confirmée") verdict = { k: "go", t: "Ta confirmation est là selon ta préparation. Passe par ta checklist avant tout." };
  return { d, fib, verdict };
}

function prepCard(m, p, active) {
  const v = prepView(p), filled = Object.keys(p).length > 0;
  return `<button class="card prepc ${active ? "active" : ""}" data-market="${esc(m)}">
    <div class="prepc-top"><b>${esc(m)}</b>${v.verdict && v.verdict.k === "stop" ? '<span class="chip red">pas de trade</span>' : p.m15 ? `<span class="chip ${p.m15 === "Cassure confirmée" ? "ok" : ""}">${esc(p.m15)}</span>` : mkOf(m).prio ? '<span class="chip gold">priorité</span>' : ""}</div>
    ${filled ? `
      <div class="prepc-dir">${v.d === 1 ? "Je cherche des <b>achats</b>" : v.d === -1 ? "Je cherche des <b>ventes</b>" : v.d === 0 ? "Aucune FVG valable" : "Tendance à définir"}</div>
      <div class="chips">${p.zoneTf ? `<span class="chip">FVG ${esc(p.zoneTf)}</span>` : ""}${v.fib.side ? `<span class="chip ${v.fib.ok === false ? "red" : v.fib.ok ? "ok" : "dim"}">${v.fib.side}</span>` : ""}</div>
      <div class="prepc-zone">${p.zBot && p.zTop ? `${esc(p.zBot)}–${esc(p.zTop)}` : "Niveaux à préciser"}${p.distZone ? ` · <b>${esc(p.distZone)}</b>` : ""}</div>`
    : `<div class="prepc-dir" style="color:var(--txt3)">Pas encore préparé · touche pour remplir</div>`}
  </button>`;
}

function pagePrep() {
  if (!P.date) P.date = isoToday();
  const mk = prepMarketsFor(P.date);
  if (!P.market || !MARKETS.includes(P.market)) P.market = mk.list[0];
  const p = getPrep(P.date, P.market);
  const v = prepView(p);
  const radios = (name, opts, cur) => `<div class="seg wrap">${withCur(opts, cur).map((o) => `<label class="seg-opt"><input type="radio" name="${name}" value="${esc(o)}" ${cur === o ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</div>`;
  const inp = (name, ph, type = "text") => `<input type="${type}" ${type === "number" ? 'step="any" inputmode="decimal"' : ""} name="${name}" value="${esc(p[name] == null ? "" : p[name])}" placeholder="${ph}">`;
  const today = isoToday(), tomorrow = isoToday(1);
  const marketsShown = mk.list;
  const wkp = getWeek(mondayOf(P.date), P.market), canWk = !!(wkp.H4 || wkp.H1);

  return `
  ${pageHead("Préparation", "Ma journée", "À remplir avant ma session. Je cherche ma FVG en H4, sinon en H1, je vérifie le Fibonacci, puis j'attends ma confirmation.",
    `<div class="actions">${canWk ? `<button class="btn ghost" id="fromWeek">${svg("semaine")}<span>Reprendre ma semaine</span></button>` : ""}<button class="btn ghost" id="prefill" ${P.date === today ? "" : 'disabled title="Seulement pour aujourd’hui"'}>${svg("analyse")}<span>Pré-remplir ${esc(P.market)} avec l'Analyse</span></button><div class="seg"><button data-date="${today}" class="${P.date === today ? "on" : ""}">Aujourd'hui</button><button data-date="${tomorrow}" class="${P.date === tomorrow ? "on" : ""}">Demain</button></div><input type="date" class="date-in" id="prepDate" value="${P.date}"></div>`)}
  ${p._prefill ? `<p class="note" style="margin:-6px 0 8px;color:var(--warn)">Préparation de ${esc(P.market)} pré-remplie avec l'Analyse : vérifie chaque case. Elle ne compte pas dans la validation (toi contre l'application).</p>` : ""}
  <p class="note" style="margin:-6px 0 14px">${dateFr(P.date)} · ${mk.plan ? "marchés de ton plan : " + mk.list.join(", ") : "<b style='color:var(--red2)'>pas un jour de trading de ton plan</b> (tu peux quand même préparer)"}</p>
  ${typeof dayBanner === "function" ? dayBanner(P.date, P.market) : ""}
  ${(() => { const evs = typeof eventsOn === "function" ? eventsOn(P.date) : []; return evs.length ? `<div class="rule" style="margin-bottom:16px">${svg("warn", "ic")}<div><b>Annonce${evs.length > 1 ? "s" : ""} ce jour-là :</b> ${evs.map((e) => `${esc(e.title)} à ${esc(e.time || "?")}`).join(" · ")}. Spreads élargis et mouvements violents possibles. <a href="#calendrier" class="lnk">Voir le calendrier</a></div></div>` : ""; })()}
  <div class="grid ${marketsShown.length > 3 ? "g4" : marketsShown.length > 2 ? "g3" : "g2"}" style="margin-bottom:16px">${marketsShown.map((m) => prepCard(m, getPrep(P.date, m), m === P.market)).join("")}</div>

  ${weekReminder(P.date, P.market)}
  ${v.verdict ? `<div class="verdict ${v.verdict.k}" style="margin-bottom:16px"><div class="vi">${svg(v.verdict.k === "go" ? "tick" : "stop")}</div><div><div class="vt">${esc(P.market)}</div><div class="vs">${v.verdict.t}</div></div></div>` : ""}

  <form class="grid g2" id="prepForm" autocomplete="off">
    <section class="card">
      <div class="card-title"><span class="num">1</span><h2>Ma FVG, ma tendance</h2></div>
      <div class="fields">
        <div class="field"><span>La FVG que je retiens est</span>${radios("fvgDir", ["Haussière", "Baissière", "Aucune"], p.fvgDir)}</div>
        <div class="field"><span>Trouvée en</span>${radios("zoneTf", ["H4", "H1"], p.zoneTf)}<p class="note" style="margin:0">Le H4 d'abord. Le H1 seulement si le H4 n'a pas de FVG valable.</p></div>
        <div class="row2">
          <label class="field"><span>Haut de la FVG</span>${inp("zTop", "haut", "number")}</label>
          <label class="field"><span>Bas de la FVG</span>${inp("zBot", "bas", "number")}</label>
        </div>
        <div class="readout">${v.d === 1 ? "Tendance du jour : <b>achats seulement</b>." : v.d === -1 ? "Tendance du jour : <b>ventes seulement</b>." : v.d === 0 ? "Pas de FVG : <b>je passe</b>." : "Ta tendance s'affiche quand la FVG est choisie."}</div>
      </div>
    </section>
    <section class="card">
      <div class="card-title"><span class="num">2</span><h2>Fibonacci</h2></div>
      <div class="fields">
        <div class="row2">
          <label class="field"><span>Haut du mouvement</span>${inp("fibH", "100 %", "number")}</label>
          <label class="field"><span>Bas du mouvement</span>${inp("fibB", "0 %", "number")}</label>
        </div>
        ${v.fib.calc ? "" : `<div class="field"><span>Ou je le lis sur mon graphique : la FVG est en</span>${radios("pos", ["Premium", "Discount"], p.pos)}</div>`}
        <div class="rule ${v.fib.ok === false ? "" : "soft"}">${svg(v.fib.ok === false ? "warn" : v.fib.ok ? "tick" : "wait", "ic")}<div>${v.fib.eq != null ? `50 % à <b>${fmtNum(v.fib.eq, 5)}</b>. ` : ""}${v.fib.side ? `La FVG est en <b>${v.fib.side.toLowerCase()}</b>${v.fib.ok ? " : zone valide." : v.fib.ok === false ? " : zone non valide, je passe." : "."}` : "Baissière en premium, haussière en discount. Sinon, la FVG n'est pas valide."}</div></div>
      </div>
    </section>
    <section class="card">
      <div class="card-title"><span class="num">3</span><h2>Ma confirmation · M30 / M15</h2></div>
      <div class="fields">
        <div class="field"><span>Le prix par rapport à ma FVG</span>${radios("distZone", ["En cours", "Proche", "Sur la zone"], p.distZone)}</div>
        <div class="field"><span>Où j'en suis</span>${radios("m15", M15_STATES, p.m15)}</div>
        <div class="field"><span>J'attends la cassure de</span>${radios("conf", CONFS, p.conf)}</div>
        <p class="note" style="margin:0">Seule une clôture au-delà compte. Un rejet dans la FVG n'est pas une cassure.</p>
      </div>
    </section>
    <section class="card">
      <div class="card-title"><span class="num">4</span><h2>Contexte Daily</h2></div>
      <div class="fields">
        <p class="note" style="margin:0">Facultatif. C'est la FVG H4 ou H1 qui décide.</p>
        <div class="field"><span>Daily</span>${radios("biasD", ["Haussier", "Baissier", "Neutre"], p.biasD)}</div>
      </div>
    </section>
  </form>
  <p class="note" id="prepSaved" style="margin-top:10px">Chaque changement est enregistré automatiquement.</p>`;
}

BINDS.preparation = (view) => {
  view.querySelectorAll("[data-date]").forEach((b) => b.addEventListener("click", () => { P.date = b.dataset.date; P.market = null; render(); }));
  const di = view.querySelector("#prepDate"); di && di.addEventListener("change", () => { if (di.value) { P.date = di.value; P.market = null; render(); } });
  view.querySelectorAll("[data-market]").forEach((b) => b.addEventListener("click", () => { P.market = b.dataset.market; render(); }));
  const fw = view.querySelector("#fromWeek");
  fw && fw.addEventListener("click", () => {
    const w = getWeek(mondayOf(P.date), P.market), q = weekZone(w), z = q.z || {}, p = Object.assign({}, getPrep(P.date, P.market));
    const auto = { fvgDir: q.d === 1 ? "Haussière" : q.d === -1 ? "Baissière" : undefined, zoneTf: q.k, zTop: num(z.top), zBot: num(z.bot), pos: ["Premium", "Discount"].includes(z.pos) ? z.pos : undefined, biasD: (w.D || {}).biais };
    let n = 0; Object.entries(auto).forEach(([k, x]) => { if (x != null && x !== "" && (p[k] == null || p[k] === "")) { p[k] = String(x); n++; } });
    setPrep(P.date, P.market, p); toast(n ? `${n} case(s) reprises de ta semaine.` : "Tout était déjà rempli."); render();
  });
  // pré-remplissage : seules les cases vides sont remplies, tu gardes le dernier mot
  const pf = view.querySelector("#prefill");
  pf && pf.addEventListener("click", async () => {
    pf.disabled = true; pf.querySelector("span").textContent = "Analyse en cours…";
    try {
      const r = await runAnalysis(P.market);
      const d = r.dec, rd = (x) => (x == null ? undefined : String(+x.toFixed(d))), z = r.zone;
      const auto = { fvgDir: r.dir === 1 ? "Haussière" : r.dir === -1 ? "Baissière" : "Aucune", zoneTf: r.zTf, zTop: z ? rd(z.top) : undefined, zBot: z ? rd(z.bot) : undefined, fibH: z ? rd(r.leg.hi) : undefined, fibB: z ? rd(r.leg.lo) : undefined, distZone: r.where, m15: z ? r.m15State : undefined, conf: r.conf, biasD: r.live ? bTxt(r.bias) : undefined };
      const p = Object.assign({}, getPrep(P.date, P.market));
      let n = 0;
      Object.entries(auto).forEach(([k, val]) => { if (val != null && val !== "" && (p[k] == null || p[k] === "")) { p[k] = val; n++; } });
      p._prefill = true;
      setPrep(P.date, P.market, p);
      toast(`${n} case(s) remplie(s) par l'Analyse. Vérifie et corrige ce qui ne colle pas.${r.proxy ? " Or : quelques dollars d'écart possibles avec ton courtier." : ""}`, 6000);
    } catch (e) { toast("Pré-remplissage impossible : " + (e.message || e)); }
    render();
  });
  const f = view.querySelector("#prepForm");
  if (!f) return;
  let tmr = null;
  const save = (rerender) => {
    const fd = new FormData(f), v = {};
    for (const [k, val] of fd.entries()) if (val !== "") v[k] = val;
    // les cases de l'ancienne stratégie n'ont plus de champ : on garde ce qui y était noté
    Object.entries(getPrep(P.date, P.market)).forEach(([k, x]) => { if (!(k in v) && !PREP_FIELDS.includes(k)) v[k] = x; });
    if (getPrep(P.date, P.market)._prefill) v._prefill = true;
    setPrep(P.date, P.market, v);
    view.querySelector("#prepSaved").textContent = "Enregistré ✓";
    if (rerender) { const y = window.scrollY; render(); window.scrollTo(0, y); }
  };
  f.addEventListener("change", () => save(true));
  f.addEventListener("input", (e) => { if (e.target.type !== "radio" && e.target.type !== "checkbox") { clearTimeout(tmr); tmr = setTimeout(() => save(false), 400); } });
};
PAGES.preparation = pagePrep;
