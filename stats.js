/* Module E — Statistiques et discipline (phase 3) : tout est calculé depuis le journal, rien n'est saisi à la main */
"use strict";

const ST = { period: "tout", unit: "R", by: "Marché", off: false };

function summarize(tr) {
  const n = tr.length;
  const wins = tr.filter((t) => t.r > 0).length, be = tr.filter((t) => t.r === 0).length, loss = tr.filter((t) => t.r < 0).length;
  const totR = tr.reduce((s, t) => s + (+t.r || 0), 0);
  const usdT = tr.filter((t) => t.usd != null && t.usd !== "" && !isNaN(t.usd));
  const totUSD = usdT.reduce((s, t) => s + +t.usd, 0);
  const resp = tr.filter((t) => t.respect).length;
  return { n, wins, be, loss, totR, avgR: n ? totR / n : 0, wr: n ? wins / n : 0, totUSD, hasUSD: usdT.length > 0, resp, disc: n ? resp / n : 0 };
}

/* courbe cumulée (R ou $) : touche ou survole pour lire chaque trade */
function curve(points, unit) {
  if (points.length < 1) return `<div class="chart-empty">La courbe apparaîtra après ton premier trade.</div>`;
  const vals = [0, ...points.map((v) => Math.round(v * 100) / 100)], lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo || 1) * 0.12, a = lo - pad, b = hi + pad;
  const x = (i) => (i / (vals.length - 1)) * 100, y = (v) => 100 - ((v - a) / (b - a)) * 100, f = unit === "R" ? fmtR : fmtUSD, last = vals[vals.length - 1], c = last < 0 ? "var(--red2)" : last > 0 ? "var(--ok)" : "var(--txt2)";
  const d = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const ticks = [...new Set([hi, 0, lo])].filter((v, i, l) => !v || Math.abs(v) > (b - a) * 0.09);
  return `<div class="cv" data-cv="${esc(JSON.stringify(vals.map((v, i) => [x(i), y(v), f(v)])))}" role="img" aria-label="Évolution cumulée en ${unit}, de 0 à ${esc(f(last))} en ${points.length} trade${points.length > 1 ? "s" : ""}" style="--c:${c}">
    <div class="cv-y">${ticks.map((v) => `<span style="top:${y(v)}%">${v ? f(v) : "0"}</span>`).join("")}</div>
    <div class="cv-p">${ticks.map((v) => `<hr class="${v ? "" : "z"}" style="top:${y(v)}%">`).join("")}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d} L100,${y(0)} L0,${y(0)} Z" fill="var(--c)" fill-opacity=".1"/><path d="${d}" fill="none" stroke="var(--c)" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
      <i class="cv-l" hidden></i><i class="cv-d" style="left:100%;top:${y(last)}%"></i><output class="cv-t" hidden></output></div></div>`;
}
/* lecture au survol ou au doigt, sur toutes les courbes de l'application */
document.addEventListener("pointermove", (e) => {
  const cv = e.target.closest && e.target.closest(".cv");
  document.querySelectorAll(".cv.on").forEach((o) => { if (o !== cv) { o.classList.remove("on"); o.querySelector(".cv-l").hidden = o.querySelector(".cv-t").hidden = true; } });
  if (!cv) return;
  const P = JSON.parse(cv.dataset.cv), box = cv.querySelector(".cv-p"), r = box.getBoundingClientRect(), i = Math.max(0, Math.min(P.length - 1, Math.round(((e.clientX - r.left) / r.width) * (P.length - 1)))), [x, y, t] = P[i], l = cv.querySelector(".cv-l"), o = cv.querySelector(".cv-t");
  cv.classList.add("on"); l.hidden = o.hidden = false; l.style.left = x + "%";
  o.textContent = i ? `Trade ${i} · ${t}` : "Départ"; o.style.top = y + "%"; o.style.left = x + "%"; o.style.transform = `translate(${x > 70 ? "calc(-100% - 10px)" : "10px"}, -50%)`;
});

/* une ligne par groupe : la barre part de zéro, à droite les gains, à gauche les pertes */
function barRows(rows) {
  const on = rows.filter(([, s]) => s.n), off = rows.filter(([k, s]) => !s.n && !/Non renseignée|Pas rattachée/.test(k)).map(([k]) => k);
  const max = Math.max(1, ...on.map(([, s]) => Math.abs(s.totR))), neg = on.some(([, s]) => s.totR < 0), pos = on.some(([, s]) => s.totR > 0), z = neg ? (pos ? 50 : 100) : 0, span = neg && pos ? 50 : 100;
  return `${on.length ? `<ul class="br">${on.map(([k, s]) => { const w = (Math.abs(s.totR) / max) * span; return `<li><b>${esc(k)}</b><div class="br-t"><i style="left:${z}%"></i>${w ? `<u class="${s.totR < 0 ? "l" : "g"}" style="left:${s.totR < 0 ? z - w : z}%;width:${w}%"></u>` : ""}</div><strong>${s.totR ? fmtR(s.totR) : "0R"}</strong><small>${s.n} trade${s.n > 1 ? "s" : ""} · ${Math.round(s.wr * 100)} % gagnants · moyenne ${s.avgR ? fmtR(s.avgR) : "0R"}</small></li>`; }).join("")}</ul>` : `<p class="note">Aucun trade ici pour l'instant.</p>`}
    ${off.length && on.length ? `<p class="note">Pas encore de trade : ${esc(off.join(", "))}.</p>` : ""}`;
}

/* les façons de regarder mes trades */
function statGroups(tr, acc) {
  const dq = (t) => dayQuality(t.date, t.marche).k, ann = new Set(getEvents().filter((e) => e.prem !== false).map((e) => e.date)), full = (t) => t.checklist && t.checklist.n === t.checklist.total && !t.checklist.blocked;
  return [
    ["Marché", MARKETS.map((m) => [m, (t) => t.marche === m])],
    ["Session", [...SESSIONS.map((s) => [s.id, (t) => tradeSes(t) === s.id]), ["Hors session", (t) => tradeSes(t) === "Hors session"], ["Non renseignée", (t) => !t.hEntree]]],
    ["Jour", [[2, "Mardi"], [3, "Mercredi"], [4, "Jeudi"], [6, "Samedi"]].map(([d, n]) => [n, (t) => weekdayOf(t.date) === d]).concat([["Hors plan", (t) => ![2, 3, 4, 6].includes(weekdayOf(t.date))]])],
    ["Confirmation", [...CONFS.map((c) => [c, (t) => t.conf === c]), ["Non renseignée", (t) => !t.conf]]],
    ["Cassure", [["M30", (t) => t.ltf === "M30"], ["M15", (t) => t.ltf === "M15"], ["Non renseignée", (t) => !t.ltf]]],
    ["Zone", [["FVG H4", (t) => t.zoneTf === "H4"], ["FVG H1", (t) => t.zoneTf === "H1"], ...(tr.some((t) => t.zoneTf === "Daily") ? [["FVG Daily", (t) => t.zoneTf === "Daily"]] : []), ["Non renseignée", (t) => !t.zoneTf]]],
    ["Qualité du jour", [["Bon jour", (t) => dq(t) === "ok"], ["Prudence", (t) => dq(t) === "warn"], ["Jour à éviter", (t) => dq(t) === "bad"]]],
    ["Annonces", [["Jour avec annonce", (t) => ann.has(t.date)], ["Jour calme", (t) => !ann.has(t.date)]]],
    ["Émotion", [...EMOS.map((e) => [e, (t) => t.emoAvant === e]), ["Non renseignée", (t) => !t.emoAvant]]],
    ["Checklist", [["Complète", full], ["Incomplète", (t) => t.checklist && !full(t)], ["Pas rattachée", (t) => !t.checklist]]],
    ...(acc === "Tous" ? [["Compte", [...COMPTES.map((c) => ["Compte " + c.toLowerCase(), (t) => t.compte === c]), ["Non renseignée", (t) => !COMPTES.includes(t.compte)]]]] : []),
    ...(tr.some(isOld) ? [["Stratégie", [["3.0", (t) => !isOld(t)], ["Ancienne (1.0 / 1.1)", isOld]]]] : []),
  ].map(([n, rows]) => [n, rows.map(([k, f]) => [k, summarize(tr.filter(f))])]);
}

const ST_MIN = 30; // en dessous, un résultat ne prouve encore rien
function pageStats() {
  const acc = accView();
  let tr = accTrades().sort((a, b) => (a.date + (a.hEntree || "")).localeCompare(b.date + (b.hEntree || "")));
  if (ST.period === "30j") tr = tr.filter((t) => t.date >= addDays(isoToday(), -30));
  if (ST.period === "semaine") tr = tr.filter((t) => t.date >= mondayOf(isoToday()));
  const s = summarize(tr), usd = tr.filter((t) => t.usd != null && t.usd !== "" && !isNaN(t.usd));
  if (acc === "Tous") s.hasUSD = false; // l'argent de la démo et l'argent réel ne s'additionnent pas
  const unit = s.hasUSD ? ST.unit : "R", cum = (l, f) => { let c = 0; return l.map((t) => (c += f(t))); };
  const pts = unit === "R" ? cum(tr, (t) => +t.r || 0) : cum(usd, (t) => +t.usd);
  const off = tr.filter((t) => !t.respect), motifs = {}; off.forEach((t) => (t.manque || []).forEach((m) => (motifs[m] = (motifs[m] || 0) + 1)));
  const G = statGroups(tr, acc), cur = G.find((g) => g[0] === ST.by) || G[0], pl = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
  const seg = `<div class="seg">${[["tout", "Tout"], ["30j", "30 jours"], ["semaine", "Cette semaine"]].map(([k, l]) => `<button type="button" data-period="${k}" class="${ST.period === k ? "on" : ""}" aria-pressed="${ST.period === k}">${l}</button>`).join("")}</div>`;
  const head = `${pageHead("Stats", "Mes résultats", "Calculés depuis mon journal.", seg)}${accBar()}`;
  if (!s.n) return `${head}<section class="card s0"><div class="s0-g" aria-hidden="true"><svg viewBox="0 0 800 240" preserveAspectRatio="none"><path class="a" d="M0 190C60 180 90 150 150 160S240 120 300 130 380 90 450 105 540 60 610 75 720 30 800 34V240H0Z"/><path class="l" d="M0 190C60 180 90 150 150 160S240 120 300 130 380 90 450 105 540 60 610 75 720 30 800 34"/></svg></div><h2>${ST.period === "tout" ? "Ma courbe commence ici" : "Aucun trade ici"}</h2><p>${ST.period === "tout" ? "Note ton premier trade : ta réussite, ta moyenne et ta discipline se calculent toutes seules." : "Choisis une période plus longue, ou un autre compte."}</p><a class="btn red" href="#journal">Ouvrir mon journal</a></section>`;
  const parts = [["g", s.wins, "gagnant"], ["z", s.be, "à BE"], ["l", s.loss, "perdant"]], money = unit === "$" ? s.totUSD : s.totR;
  return `${head}
  <section class="card st">
    <div class="st-a"><small>Résultat total</small><strong>${unit === "$" ? fmtUSD(money) : s.totR ? fmtR(s.totR) : "0R"}</strong><p>${pl(s.n, "trade")}${unit === "$" ? ` · ${s.totR ? fmtR(s.totR) : "0R"}` : s.hasUSD ? ` · ${fmtUSD(s.totUSD)}` : ""}</p>
      <div class="st-s" role="img" aria-label="${parts.map(([, n, l]) => `${n} ${l}`).join(", ")}">${parts.filter((p) => p[1]).map(([k, n]) => `<i class="${k}" style="flex:${n}"></i>`).join("")}</div>
      <p class="st-lg">${parts.map(([k, n, l]) => `<span><i class="${k}"></i>${n} ${l}${n > 1 && k !== "z" ? "s" : ""}</span>`).join("")}</p>
      <dl><div><dt>Réussite</dt><dd>${Math.round(s.wr * 100)} %</dd></div><div><dt>Moyenne par trade</dt><dd>${s.avgR ? fmtR(s.avgR) : "0R"}</dd></div><div><dt>Plan respecté</dt><dd>${Math.round(s.disc * 100)} %</dd></div></dl></div>
    <div class="st-b"><div class="sec-head"><h2>Mon évolution</h2>${s.hasUSD ? `<div class="seg" role="group" aria-label="Unité">${["R", "$"].map((u) => `<button type="button" data-unit="${u}" class="${unit === u ? "on" : ""}" aria-pressed="${unit === u}">${u}</button>`).join("")}</div>` : ""}</div>${curve(pts, unit)}
      ${acc === "Tous" && usd.length ? `<p class="note">Choisis un compte pour voir les montants en $.</p>` : ""}</div>
  </section>
  ${s.n < ST_MIN ? `<section class="card st-m"><div><b>${s.n} trade${s.n > 1 ? "s" : ""} sur ${ST_MIN}</b><p>Trop tôt pour conclure. À partir de ${ST_MIN} trades, ces chiffres commencent à vouloir dire quelque chose.</p></div><div class="st-mb"><i style="width:${(s.n / ST_MIN) * 100}%"></i></div></section>` : ""}
  <div class="anw st-w">
    <section class="card"><h2>Où je gagne, où je perds</h2>
      <div class="st-by" role="group" aria-label="Classer mes trades par">${G.map(([n]) => `<button type="button" data-by="${esc(n)}" class="${n === cur[0] ? "on" : ""}" aria-pressed="${n === cur[0]}">${esc(n)}</button>`).join("")}</div>
      ${barRows(cur[1])}</section>
    <section class="card"><h2>Est-ce que je respecte mon plan ?</h2>
      ${barRows([["Dans mon plan", summarize(tr.filter((t) => t.respect))], ["Hors plan", summarize(off)]])}
      ${off.length ? `<h3>Ce qui revient le plus</h3><ul class="st-mo">${Object.entries(motifs).sort((a, b) => b[1] - a[1]).map(([m, n]) => `<li><span>${esc(m)}</span><b>${n}</b></li>`).join("") || `<li><span>Aucun motif noté</span></li>`}</ul>
      <details data-det="stoff" ${ST.off ? "open" : ""}><summary>Voir ${off.length > 1 ? `les ${off.length} trades` : "le trade"} hors plan</summary>${off.slice().reverse().map((t) => `<div class="offrow"><b>${dateFr(t.date)}</b> · ${esc(t.marche)} · ${t.r === 0 ? "BE" : fmtR(t.r)}<div class="note">${esc((t.manque || []).join(", "))}</div></div>`).join("")}</details>` : `<p class="note">Aucun trade hors plan. C'est exactement ce qu'on veut.</p>`}</section>
  </div>`;
}

BINDS.stats = (view) => {
  bindAcc(view);
  const on = (s, f) => view.querySelectorAll(s).forEach((b) => b.addEventListener("click", () => { const y = window.scrollY; f(b.dataset); render(); window.scrollTo(0, y); }));
  on("[data-period]", (d) => { ST.period = d.period; }); on("[data-unit]", (d) => { ST.unit = d.unit; }); on("[data-by]", (d) => { ST.by = d.by; });
  const o = view.querySelector('[data-det="stoff"]'); if (o) o.addEventListener("toggle", () => { ST.off = o.open; });
};
PAGES.stats = pageStats;
