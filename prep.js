/* Module A — Préparation de journée (phase 4) : Juvince remplit, la plateforme présente proprement, dans l'ordre de sa séquence */
"use strict";

const P = { date: null, market: null };

function prepMarketsFor(date) {
  const wd = weekdayOf(date);
  const list = MK.filter((m) => m.days.includes(wd)).map((m) => m.id);
  return list.length ? { list, plan: true } : { list: MARKETS.filter((m) => !mkOf(m).synth), plan: false };
}
const getPrep = (date, m) => { const { _t, ...p } = ((DB.get("prep", {})[date] || {})[m]) || {}; return p; };
function setPrep(date, m, v) { const all = DB.get("prep", {}); all[date] = all[date] || {}; all[date][m] = Object.assign({}, v, { _t: Date.now() }); DB.set("prep", all); }
const num = (v) => { const x = parseFloat(String(v == null ? "" : v).replace(",", ".")); return isNaN(x) ? null : x; };

function prepView(p) {
  const pdh = num(p.pdh), pdl = num(p.pdl), px = num(p.prix), top = num(p.zTop), bot = num(p.zBot);
  const mid = top != null && bot != null ? (top + bot) / 2 : null;
  const tgt = p.dir === "PDH" ? pdh : p.dir === "PDL" ? pdl : null;
  const dist = tgt != null && px != null ? Math.abs(tgt - px) : null;
  let verdict = null;
  if (p.hasFvg === "Non") verdict = { k: "stop", t: "Aucune zone d'intérêt : ce marché n'est pas négociable pour toi aujourd'hui." };
  else if (p.biasD === "Neutre") verdict = { k: "stop", t: "Biais Daily neutre : pas de direction claire, pas de trade." };
  else if (p.m15 === "Séquence complète") verdict = { k: "go", t: "Tes 6 étapes sont faites selon ta préparation. Passe par ta checklist avant tout." };
  return { mid, dist, tgt, verdict };
}

function prepCard(m, p, active) {
  const v = prepView(p);
  const filled = Object.keys(p).length > 0;
  const bc = (b) => (b === "Haussier" ? "ok" : b === "Baissier" ? "red" : "dim");
  return `<button class="card prepc ${active ? "active" : ""}" data-market="${esc(m)}">
    <div class="prepc-top"><b>${esc(m)}</b>${v.verdict && v.verdict.k === "stop" ? '<span class="chip red">pas de trade</span>' : p.m15 ? `<span class="chip ${p.m15 === "Séquence complète" ? "ok" : ""}">${esc(p.m15)}</span>` : ""}</div>
    ${filled ? `
      <div class="prepc-dir">${p.dir ? `Vers le <b>${p.dir}</b>${v.dist != null ? ` · ${fmtNum(v.dist)} pts` : ""}` : "Direction à définir"}</div>
      <div class="chips"><span class="chip ${bc(p.biasD)}">D ${esc(p.biasD || "?")}</span><span class="chip ${bc(p.biasH4)}">H4 ${esc(p.biasH4 || "?")}</span>${p.golden ? '<span class="chip gold">golden zone</span>' : ""}</div>
      <div class="prepc-zone">${p.zoneTf || p.zTop || p.zBot ? `FVG ${esc(p.zoneTf || "")} ${p.zBot && p.zTop ? esc(p.zBot) + "–" + esc(p.zTop) : "niveaux à préciser"}${v.mid != null ? ` · 50 % ${fmtNum(v.mid, 5)}` : ""}` : "Zone à définir"}${p.distZone ? ` · <b>${esc(p.distZone)}</b>` : ""}</div>`
    : `<div class="prepc-dir" style="color:var(--txt3)">Pas encore préparé · touche pour remplir</div>`}
  </button>`;
}

function pagePrep() {
  if (!P.date) P.date = isoToday();
  const mk = prepMarketsFor(P.date);
  if (!P.market || !MARKETS.includes(P.market)) P.market = mk.list[0];
  const p = getPrep(P.date, P.market);
  const v = prepView(p);
  const radios = (name, opts, cur) => `<div class="seg wrap">${opts.map((o) => `<label class="seg-opt"><input type="radio" name="${name}" value="${esc(o)}" ${cur === o ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</div>`;
  const inp = (name, ph, type = "text") => `<input type="${type}" ${type === "number" ? 'step="any" inputmode="decimal"' : ""} name="${name}" value="${esc(p[name] == null ? "" : p[name])}" placeholder="${ph}">`;
  const today = isoToday(), tomorrow = isoToday(1);
  const marketsShown = mk.list;
  const wkp = getWeek(mondayOf(P.date), P.market), canWk = !!(wkp.D || wkp.H4);

  return `
  ${pageHead("Préparation", "Ma journée", "À remplir en session d'Asie ou de Londres. Je pars de mon scénario de la semaine, puis je l'adapte au jour.",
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
      <div class="card-title"><span class="num">1</span><h2>Direction Daily</h2></div>
      <div class="fields">
        <div class="field"><span>Modèle du jour</span>${radios("modele", ["1.0", "1.1"], p.modele)}<p class="note" style="margin:0">1.0 : IRL → ERL, Daily et H1 puis M5. 1.1 : BSL ↔ SSL, H4 puis M15 ou M5.</p></div>
        <div class="field"><span>Le marché va chercher</span>${radios("dir", ["PDH", "PDL"], p.dir)}</div>
        <div class="row3">
          <label class="field"><span>PDH</span>${inp("pdh", "plus haut d'hier", "number")}</label>
          <label class="field"><span>PDL</span>${inp("pdl", "plus bas d'hier", "number")}</label>
          <label class="field"><span>Prix actuel</span>${inp("prix", "prix", "number")}</label>
        </div>
        <div class="readout">${v.dist != null ? `Distance jusqu'au ${p.dir} : <b>${fmtNum(v.dist)} points</b>` : "Indique la direction, le PDH / PDL et le prix pour voir la distance."}</div>
      </div>
    </section>
    <section class="card">
      <div class="card-title"><span class="num">2</span><h2>Biais Dow</h2></div>
      <div class="fields">
        <div class="field"><span>Daily</span>${radios("biasD", ["Haussier", "Baissier", "Neutre"], p.biasD)}</div>
        <label class="field"><span>Dernier BOS ou CHoCH Daily</span>${inp("evD", "ex. CHoCH baissier 3870")}</label>
        <div class="field"><span>H4</span>${radios("biasH4", ["Haussier", "Baissier", "Neutre"], p.biasH4)}</div>
        <label class="field"><span>Dernier BOS ou CHoCH H4</span>${inp("evH4", "ex. BOS baissier 3503")}</label>
      </div>
    </section>
    <section class="card">
      <div class="card-title"><span class="num">3</span><h2>Zone d'intérêt</h2></div>
      <div class="fields">
        <div class="field"><span>FVG retenue en</span>${radios("zoneTf", ["Daily", "H4", "H1"], p.zoneTf)}</div>
        <div class="row2">
          <label class="field"><span>Haut de la FVG</span>${inp("zTop", "haut", "number")}</label>
          <label class="field"><span>Bas de la FVG</span>${inp("zBot", "bas", "number")}</label>
        </div>
        <div class="readout">${v.mid != null ? `50 % de la FVG : <b>${fmtNum(v.mid, 5)}</b>` : "Le 50 % s'affiche quand le haut et le bas sont remplis."}</div>
        <label class="chip-ck big"><input type="checkbox" name="golden" ${p.golden ? "checked" : ""}><span>Golden zone : une FVG H4 et une FVG H1 dans la même zone</span></label>
      </div>
    </section>
    <section class="card">
      <div class="card-title"><span class="num">4</span><h2>Prix et exécution</h2></div>
      <div class="fields">
        <div class="field"><span>Distance du prix vers la zone</span>${radios("distZone", ["En cours", "Proche", "Sur la zone"], p.distZone)}</div>
        <div class="field"><span>Où en est mon scénario d'exécution</span>${radios("m15", M15_STATES, p.m15)}</div>
        <div class="field"><span>Ai-je une zone d'intérêt ? FVG Daily / H1, ou liquidité H4 prise</span>${radios("hasFvg", ["Oui", "Non"], p.hasFvg)}</div>
        <p class="note" style="margin:0">Pas de scénario clair = marché pas négociable aujourd'hui. Je passe.</p>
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
    const w = getWeek(mondayOf(P.date), P.market), zk = ["H4", "D"].find((k) => w[k] && w[k].zone && w[k].zone !== "Aucune"), z = zk ? w[zk] : {}, p = Object.assign({}, getPrep(P.date, P.market));
    const auto = { biasD: (w.D || {}).biais, biasH4: (w.H4 || {}).biais, zoneTf: zk === "D" ? "Daily" : zk, zTop: num(z.top), zBot: num(z.bot), modele: (w.sc || {}).modele, hasFvg: zk ? "Oui" : undefined };
    let n = 0; Object.entries(auto).forEach(([k, x]) => { if (x != null && x !== "" && (p[k] == null || p[k] === "")) { p[k] = String(x); n++; } });
    setPrep(P.date, P.market, p); toast(n ? `${n} case(s) reprises de ta semaine.` : "Tout était déjà rempli."); render();
  });
  // pré-remplissage : seules les cases vides sont remplies, tu gardes le dernier mot
  const pf = view.querySelector("#prefill");
  pf && pf.addEventListener("click", async () => {
    pf.disabled = true; pf.querySelector("span").textContent = "Analyse en cours…";
    try {
      const r = await runAnalysis(P.market, getPrep(P.date, P.market).modele || "1.0");
      const d = r.dec, rd = (x) => (x == null ? undefined : String(+x.toFixed(d)));
      const auto = { dir: r.tgt, pdh: rd(r.pdh), pdl: rd(r.pdl), prix: rd(r.px), biasD: r.biasTxt, evD: r.evD, biasH4: r.biasH4, evH4: r.evH4, zoneTf: r.zTf, zTop: r.zone ? rd(r.zone.top) : undefined, zBot: r.zone ? rd(r.zone.bot) : undefined, distZone: r.where, m15: r.m15State, hasFvg: r.zone ? "Oui" : "Non" };
      const p = Object.assign({}, getPrep(P.date, P.market));
      let n = 0;
      Object.entries(auto).forEach(([k, val]) => { if (val != null && val !== "" && (p[k] == null || p[k] === "")) { p[k] = val; n++; } });
      if (r.golden && !p.golden) { p.golden = true; n++; }
      p._prefill = true;
      setPrep(P.date, P.market, p);
      toast(`${n} case(s) remplie(s) par l'Analyse. Vérifie et corrige ce qui ne colle pas.${r.proxy ? " Niveaux de l'or en PAXG : ajuste-les à ton XAUUSD." : ""}`, 6000);
    } catch (e) { toast("Pré-remplissage impossible : " + (e.message || e)); }
    render();
  });
  const f = view.querySelector("#prepForm");
  if (!f) return;
  let tmr = null;
  const save = (rerender) => {
    const fd = new FormData(f), v = {};
    for (const [k, val] of fd.entries()) if (k !== "golden" && val !== "") v[k] = val;
    if (f.golden.checked) v.golden = true;
    if (getPrep(P.date, P.market)._prefill) v._prefill = true;
    setPrep(P.date, P.market, v);
    view.querySelector("#prepSaved").textContent = "Enregistré ✓";
    if (rerender) { const y = window.scrollY; render(); window.scrollTo(0, y); }
  };
  f.addEventListener("change", () => save(true));
  f.addEventListener("input", (e) => { if (e.target.type !== "radio" && e.target.type !== "checkbox") { clearTimeout(tmr); tmr = setTimeout(() => save(false), 400); } });
};
PAGES.preparation = pagePrep;
