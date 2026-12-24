/* Module E — Statistiques et discipline (phase 3) : tout est calculé depuis le journal, rien n'est saisi à la main */
"use strict";

const ST = { period: "tout" };

function summarize(tr) {
  const n = tr.length;
  const wins = tr.filter((t) => t.r > 0).length, be = tr.filter((t) => t.r === 0).length, loss = tr.filter((t) => t.r < 0).length;
  const totR = tr.reduce((s, t) => s + (+t.r || 0), 0);
  const usdT = tr.filter((t) => t.usd != null && t.usd !== "" && !isNaN(t.usd));
  const totUSD = usdT.reduce((s, t) => s + +t.usd, 0);
  const resp = tr.filter((t) => t.respect).length;
  return { n, wins, be, loss, totR, avgR: n ? totR / n : 0, wr: n ? wins / n : 0, totUSD, hasUSD: usdT.length > 0, resp, disc: n ? resp / n : 0 };
}

/* courbe cumulée en SVG (R ou $) */
function curve(points, unit) {
  if (points.length < 1) return `<div class="chart-empty">La courbe apparaîtra après ton premier trade.</div>`;
  const W = 640, H = 200, P = 26;
  const vals = [0, ...points];
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), rng = hi - lo || 1;
  const x = (i) => P + (i / Math.max(1, vals.length - 1)) * (W - 2 * P);
  const y = (v) => H - P - ((v - lo) / rng) * (H - 2 * P);
  const d = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${d} L${x(vals.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;
  const last = vals[vals.length - 1];
  const col = last >= 0 ? "#22c55e" : "#ff3b4a";
  const fmt = (v) => (unit === "R" ? fmtR(v) : fmtUSD(v));
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Évolution cumulée en ${unit}">
    <defs><linearGradient id="g${unit}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".35"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    <line x1="${P}" x2="${W - P}" y1="${y(0)}" y2="${y(0)}" class="zero"/>
    <text x="${P}" y="${y(0) - 6}" class="axis">0</text>
    <text x="${W - P}" y="${P - 8}" class="axis" text-anchor="end">max ${fmt(hi)}</text>
    <path d="${area}" fill="url(#g${unit})"/>
    <path d="${d}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" class="draw"/>
    ${vals.map((v, i) => (i ? `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="${col}"><title>Trade ${i} : ${fmt(v)}</title></circle>` : "")).join("")}
  </svg>`;
}

function ring(p, label, sub) {
  const c = 2 * Math.PI * 52, pct = Math.round(p * 100);
  const col = p >= 0.8 ? "var(--ok)" : p >= 0.5 ? "var(--warn)" : "var(--red)";
  return `<div class="gauge-wrap" style="width:140px;height:140px">
    <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="ring-bg" style="stroke-width:10"/><circle cx="60" cy="60" r="52" class="ring-fg" style="stroke-width:10;stroke:${col};stroke-dasharray:${c};stroke-dashoffset:${c * (1 - p)}"/></svg>
    <div class="gauge-center"><div class="big" style="font-size:30px">${pct}%</div><div class="lbl">${label}</div></div>
  </div>${sub ? `<p class="note" style="margin-top:8px;text-align:center">${sub}</p>` : ""}`;
}

function table(rows, keyName) {
  return `<table class="tbl"><thead><tr><th>${keyName}</th><th>Trades</th><th>Gagnants</th><th>R total</th><th>R moyen</th><th>Plan respecté</th></tr></thead><tbody>
    ${rows.map(([k, s]) => `<tr class="${s.n ? "" : "dim"}"><td><b>${k}</b></td><td>${s.n}</td><td>${s.n ? Math.round(s.wr * 100) + "%" : "—"}</td><td class="${s.totR > 0 ? "pos" : s.totR < 0 ? "neg" : ""}">${s.n ? fmtR(s.totR) : "—"}</td><td>${s.n ? fmtR(s.avgR) : "—"}</td><td>${s.n ? Math.round(s.disc * 100) + "%" : "—"}</td></tr>`).join("")}
  </tbody></table>`;
}

function pageStats() {
  const acc = accView();
  let tr = accTrades().sort((a, b) => (a.date + (a.hEntree || "")).localeCompare(b.date + (b.hEntree || "")));
  if (ST.period === "30j") tr = tr.filter((t) => t.date >= addDays(isoToday(), -30));
  if (ST.period === "semaine") tr = tr.filter((t) => t.date >= mondayOf(isoToday()));
  const s = summarize(tr);
  if (acc === "Tous") s.hasUSD = false; // l'argent de la démo et l'argent réel ne s'additionnent pas
  let cR = 0, cU = 0;
  const ptsR = tr.map((t) => (cR += +t.r || 0));
  const ptsU = tr.filter((t) => t.usd != null && t.usd !== "" && !isNaN(t.usd)).map((t) => (cU += +t.usd));
  const off = tr.filter((t) => !t.respect);
  const motifCount = {};
  off.forEach((t) => (t.manque || []).forEach((m) => (motifCount[m] = (motifCount[m] || 0) + 1)));
  const byM = MARKETS.map((m) => [m, summarize(tr.filter((t) => t.marche === m))]);
  const byD = [[2, "Mardi"], [3, "Mercredi"], [4, "Jeudi"], [6, "Samedi"]].map(([d, n]) => [n, summarize(tr.filter((t) => weekdayOf(t.date) === d))]);
  const other = tr.filter((t) => ![2, 3, 4, 6].includes(weekdayOf(t.date)));
  if (other.length) byD.push(["Autres jours (hors plan)", summarize(other)]);

  // ce qui marche pour toi : découpages fins
  const grp = (pairs) => pairs.map(([k, f]) => [k, summarize(tr.filter(f))]);
  const annDays = new Set((typeof getEvents === "function" ? getEvents() : []).filter((e) => e.prem !== false).map((e) => e.date));
  const ckFull = (t) => t.checklist && t.checklist.n === t.checklist.total && !t.checklist.blocked;
  const fine = [
    ...(acc === "Tous" ? [["Compte", grp([...COMPTES.map((c) => ["Compte " + c.toLowerCase(), (t) => t.compte === c]), ["Non renseignée", (t) => !COMPTES.includes(t.compte)]])]] : []),
    ["Session", grp([...SESSIONS.map((s) => [`${s.id} ${sesHours(s)}`, (t) => tradeSes(t) === s.id]), ["Hors session", (t) => tradeSes(t) === "Hors session"], ["Non renseignée", (t) => !t.hEntree]])],
    ["Confirmation", grp([...CONFS.map((c) => [c, (t) => t.conf === c]), ["Non renseignée", (t) => !t.conf]])],
    ["Cassure en", grp([["M30", (t) => t.ltf === "M30"], ["M15", (t) => t.ltf === "M15"], ["Non renseignée", (t) => !t.ltf]])],
    ["Zone d'attaque", grp([["FVG H4", (t) => t.zoneTf === "H4"], ["FVG H1", (t) => t.zoneTf === "H1"], ...(tr.some((t) => t.zoneTf === "Daily") ? [["FVG Daily", (t) => t.zoneTf === "Daily"]] : []), ["Non renseignée", (t) => !t.zoneTf]])],
    ...(tr.some(isOld) ? [["Stratégie", grp([["3.0", (t) => !isOld(t)], ["Ancienne (1.0 / 1.1)", isOld]])]] : []),
    ["Qualité du jour", grp([["Bon jour", (t) => typeof dayQuality !== "function" || dayQuality(t.date, t.marche).k === "ok"], ["Prudence", (t) => typeof dayQuality === "function" && dayQuality(t.date, t.marche).k === "warn"], ["Jour à éviter", (t) => typeof dayQuality === "function" && dayQuality(t.date, t.marche).k === "bad"]])],
    ["Jours d'annonce", grp([["Jour avec annonce premium", (t) => annDays.has(t.date)], ["Jour calme", (t) => !annDays.has(t.date)]])],
    ["Émotion avant d'entrer", grp(EMOS.map((e) => [e, (t) => t.emoAvant === e]).concat([["Non renseignée", (t) => !t.emoAvant]]))],
    ["Checklist au moment du trade", grp([["Complète", ckFull], ["Incomplète", (t) => t.checklist && !ckFull(t)], ["Pas rattachée", (t) => !t.checklist]])],
  ];
  const ckN = tr.filter(ckFull).length;

  const seg = `<div class="seg">${[["tout", "Tout"], ["30j", "30 jours"], ["semaine", "Cette semaine"]].map(([k, l]) => `<button data-period="${k}" class="${ST.period === k ? "on" : ""}">${l}</button>`).join("")}</div>`;
  return `
  ${pageHead("Stats", "Statistiques et discipline", "Calculées depuis ton journal. C'est l'historique de tes propres trades, pas une promesse.", seg)}
  ${accBar()}
  <div class="grid g4" style="margin-bottom:16px">
    <div class="card stat"><span class="lbl">Trades</span><span class="big">${s.n}</span><span class="sub">${s.wins} gagnants · ${s.be} BE · ${s.loss} perdants</span></div>
    <div class="card stat"><span class="lbl">Taux de réussite</span><span class="big">${s.n ? Math.round(s.wr * 100) : 0}%</span><span class="sub">trades gagnants / tous les trades</span></div>
    <div class="card stat"><span class="lbl">R moyen par trade</span><span class="big ${s.avgR < 0 ? "red" : ""}">${s.n ? fmtR(s.avgR) : "—"}</span><span class="sub">ton espérance réelle</span></div>
    <div class="card stat"><span class="lbl">R total</span><span class="big ${s.totR < 0 ? "red" : ""}">${fmtR(s.totR)}</span><span class="sub">${s.hasUSD ? fmtUSD(s.totUSD) + " renseignés" : acc === "Tous" ? "choisis un compte pour voir les $" : "montants $ non renseignés"}</span></div>
  </div>
  <div class="grid g3" style="margin-bottom:16px">
    <section class="card span2"><div class="card-title"><h2>Évolution cumulée en R</h2></div>${curve(ptsR, "R")}
      ${s.hasUSD ? `<div class="card-title" style="margin-top:14px"><h2>Évolution cumulée en $</h2></div>${curve(ptsU, "$")}` : ""}</section>
    <section class="card disc">
      <div class="card-title"><h2>Score de discipline</h2></div>
      ${ring(s.disc, "du plan", s.n ? `${s.resp} trade${s.resp > 1 ? "s" : ""} sur ${s.n} respectent toute la séquence · ${off.length} hors plan` : "Aucun trade pour l'instant.")}
      ${Object.keys(motifCount).length ? `<div class="chips" style="justify-content:center;margin-top:10px">${Object.entries(motifCount).map(([m, c]) => `<span class="chip red">${esc(m)} × ${c}</span>`).join("")}</div>` : ""}
      ${s.n ? `<p class="note" style="text-align:center;margin-top:10px">Checklist complète au moment de l'entrée : <b style="color:var(--txt)">${ckN} trade${ckN > 1 ? "s" : ""} sur ${s.n}</b></p>` : ""}
    </section>
  </div>
  <div class="grid g2" style="margin-bottom:16px">
    <section class="card"><h2>Par marché</h2><div class="tbl-wrap">${table(byM, "Marché")}</div></section>
    <section class="card"><h2>Par jour de la semaine</h2><div class="tbl-wrap">${table(byD, "Jour")}</div></section>
  </div>
  <section class="card" style="margin-bottom:16px">
    <h2>Ce qui marche pour toi</h2>
    <p class="note" style="margin-top:-6px">Compare le R moyen d'une ligne à l'autre. Avec peu de trades, les écarts ne veulent encore rien dire : il en faut au moins 20 à 30 par ligne.</p>
    <div class="grid g2">${fine.map(([n, rows]) => `<div><h3 style="margin-top:8px">${n}</h3><div class="tbl-wrap">${table(rows.filter(([k, x]) => x.n > 0 || !/Non renseignée|Pas rattachée/.test(k)), "")}</div></div>`).join("")}</div>
  </section>
  <section class="card">
    <h2>Trades hors plan</h2>
    ${off.length ? `<div class="tlist">${off.slice().reverse().map((t) => `<div class="offrow"><b>${dateFr(t.date)}</b> · ${esc(t.marche)} · <span style="color:${t.r < 0 ? "var(--red2)" : t.r > 0 ? "var(--ok)" : "var(--txt2)"}">${t.r === 0 ? "BE" : fmtR(t.r)}</span><div class="chips" style="margin-top:6px">${(t.manque || []).map((m) => `<span class="chip red">${esc(m)}</span>`).join("")}</div></div>`).join("")}</div>` : "<p>Aucun trade hors plan. C'est exactement ce qu'on veut.</p>"}
  </section>`;
}

BINDS.stats = (view) => {
  bindAcc(view);
  view.querySelectorAll("[data-period]").forEach((b) => b.addEventListener("click", () => { ST.period = b.dataset.period; render(); }));
};
PAGES.stats = pageStats;
