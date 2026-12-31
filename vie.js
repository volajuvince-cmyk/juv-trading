/* Module Vie — ce que toutes les pages partagent pour être lisibles d'un coup d'œil : badge du marché, courbe réelle des 48 dernières heures,
   anneau de progression. Les courbes viennent des mêmes bougies que l'Analyse : pas de bougies, pas de courbe. */
"use strict";

const VIE = { b: {}, at: {}, run: false, sw: null };
const VIE_BG = { DXY: ["$"], US30: ["30"] };
/* badge du marché */
function viBadge(m) {
  const own = (o) => Object.hasOwn(o, m) && o[m], L = own(VIE_BG) || (typeof PM_BG !== "undefined" && own(PM_BG)) || [m.split(" ")[0]];
  return `<span class="vb ${L.length > 1 ? "duo" : ""} ${mkOf(m).synth ? "syn" : ""}" aria-hidden="true">${L.map((x) => `<i>${esc(x)}</i>`).join("")}</span>`;
}
/* bougies H1 déjà en mémoire, de la plus fraîche à la moins fraîche */
const viBars = (m) => { const r = AN.res[m], B = r && r.data && r.data.H1, C = VIE.b[m]; return B && (!C || B[B.length - 1].t >= C[C.length - 1].t) ? B : C || (typeof PM !== "undefined" && PM.b[m]) || null; };
function viSpkIn(m) {
  const B = viBars(m), L = B ? B.slice(-49).map((b) => b.c) : [];
  if (L.length < 12) return `<span class="vsp-0"></span>`;
  const lo = Math.min(...L), hi = Math.max(...L), k = hi - lo || 1, y = (v) => 4 + (1 - (v - lo) / k) * 26, p = L.map((v, i) => `${((i / (L.length - 1)) * 100).toFixed(2)} ${y(v).toFixed(2)}`), last = L[L.length - 1], ref = L.length > 24 ? L[L.length - 25] : L[0], pc = (last / ref - 1) * 100, up = pc >= 0;
  return `<svg class="${up ? "u" : "d"}" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="M${p.join("L")}L100 34L0 34Z"/><path class="l" d="M${p.join("L")}"/></svg><i class="${up ? "u" : "d"}" style="top:${((y(last) / 34) * 100).toFixed(1)}%"></i><em class="${up ? "u" : "d"}" title="Variation sur 24 heures cotées">${pmPc(pc)}</em>`;
}
const viSpk = (m, cls = "") => `<span class="vsp ${cls}" data-spk="${esc(m)}">${viSpkIn(m)}</span>`;
/* anneau : une part par étape */
function viRing(n, tot, lab, col = "") {
  const T = Math.max(1, tot), seg = T > 1 ? "8 2" : "10 0", k = Math.min(n, T), c = `cx="36" cy="36" r="31" pathLength="${T * 10}"`;
  return `<div class="vr ${col}" role="img" aria-label="${n} sur ${tot} ${esc(lab)}"><svg viewBox="0 0 72 72" aria-hidden="true"><circle ${c} class="b" stroke-dasharray="${seg}"/>${k ? `<circle ${c} class="f" stroke-dasharray="${Array(k).fill(seg).join(" ")} 0 ${T * 10}"/>` : ""}</svg><b>${n}<span>/${tot}</span></b><small>${esc(lab)}</small></div>`;
}
/* anneau en pourcentage ; null : rien à montrer encore */
function viPct(p, lab, col = "ok") {
  const c = 'cx="36" cy="36" r="31" pathLength="100"', v = p == null ? 0 : Math.round(p * 100);
  return `<div class="vr ${col}" role="img" aria-label="${p == null ? "Pas encore de" : v + " %"} ${esc(lab)}"><svg viewBox="0 0 72 72" aria-hidden="true"><circle ${c} class="b"/>${v ? `<circle ${c} class="f" stroke-dasharray="${v} 100"/>` : ""}</svg><b>${p == null ? "–" : v}${p == null ? "" : "<span>%</span>"}</b><small>${esc(lab)}</small></div>`;
}
/* tuile d'un marché, la même sur Semaine, Journée et Analyse */
function viTile({ m, attr, on, d, off, st, warn, n, tot, mark = "" }) {
  return `<button type="button" ${attr}="${esc(m)}" class="mt ${on ? "on" : ""} ${d === 1 ? "up" : d === -1 ? "dn" : ""} ${off ? "off" : ""}" aria-pressed="${!!on}"><span class="mt-h">${viBadge(m)}<b>${esc(m)}${mark}</b></span>${viSpk(m)}<small class="${warn ? "k-warn" : ""}">${d ? `<i>${d === 1 ? "▲" : "▼"}</i> ` : ""}${st}</small><span class="mt-p" style="grid-template-columns:repeat(${tot},1fr)">${Array.from({ length: tot }, (_, i) => `<u class="${(Array.isArray(n) ? n[i] : i < n) ? "f" : ""}"></u>`).join("")}</span></button>`;
}
/* une petite scène de bougies pour les cartes sans données */
const viScene = (cls = "") => `<svg class="vc ${cls}" viewBox="0 0 320 130" aria-hidden="true">${[[70, 34, 0], [62, 26, 1], [74, 30, 0], [58, 36, 1], [44, 30, 1], [52, 24, 0], [36, 34, 1], [46, 22, 0], [28, 30, 1], [16, 32, 1]].map(([y, h, g], i) => `<g class="${g ? "g" : "r"}" style="--i:${i}"><path d="M${22 + i * 31} ${y - 12}v${h + 24}"/><rect x="${13 + i * 31}" y="${y}" width="18" height="${h}" rx="3"/></g>`).join("")}</svg>`;

/* charge les courbes qui manquent, une par une, sans gêner la lecture en cours */
async function viRun() {
  if (VIE.run) return;
  VIE.run = true;
  const todo = () => [...new Set([...document.querySelectorAll("#view [data-spk]")].map((e) => e.dataset.spk))].find((m) => mkOf(m).auto && !(Date.now() - (VIE.at[m] || 0) < 600000));
  for (let m = todo(); m; m = todo()) {
    VIE.at[m] = Date.now();
    try { VIE.b[m] = await liveBars(m, "H1"); } catch (e) { /* la courbe manque, rien d'autre ne change */ }
    viPut(m);
    await new Promise((r) => setTimeout(r, 120));
  }
  VIE.run = false;
}
const viPut = (m) => document.querySelectorAll("#view [data-spk]").forEach((e) => { if (e.dataset.spk === m) { e.innerHTML = viSpkIn(m); e.classList.add("new"); } });
/* après chaque dessin de page */
function viOn() { if (document.querySelector("#view [data-spk]")) setTimeout(viRun, 500); }
/* changement de marché : le contenu glisse doucement au lieu de sauter */
function viSwap() { const v = document.getElementById("view"); v.dataset.sw = "1"; clearTimeout(VIE.sw); VIE.sw = setTimeout(() => { delete v.dataset.sw; }, 420); }
