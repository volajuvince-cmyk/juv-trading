/* Le scénario d'exécution unique de JUV STRATÉGIE 2.0, lu bougie par bougie.
   1. première prise de liquidité · 2. deuxième prise de liquidité + une FVG repérée · 3. cette FVG casse (IFVG)
   4. MSS qui laisse une FVG · 5. cette FVG est rebalancée · 6. rejet, puis bougie de displacement (≥ 50 % de la bougie
   qui a rebalancé). Un seul élément manque = on se méfie du trade. */
"use strict";

const EXEC_STEPS = [
  ["1re prise de liquidité", "Je regarde, je ne fais rien."],
  ["2e prise de liquidité + FVG repérée", "Le dernier swing est pris et je repère la FVG qui pourrait encore soutenir le prix."],
  ["IFVG : cette FVG casse", "Le niveau institutionnel qui tenait le prix ne tient plus."],
  ["MSS qui laisse une FVG", "La structure change. Un order block en plus, c'est encore mieux."],
  ["La FVG est rebalancée", "Le prix revient dans la FVG du MSS."],
  ["Rejet puis displacement", "La bougie est rejetée, la suivante reprend au moins 50 % de la bougie qui a rebalancé."],
];
const M15_STATES = ["En attente", "1re prise de liquidité", "2e prise + FVG repérée", "IFVG faite", "MSS avec FVG", "FVG rebalancée", "Séquence complète"];

/* E = bougies {t,o,h,l,c} de l'unité d'exécution · dir = -1 vente, 1 achat · s = indice où le prix atteint la zone */
function execSeq(E, dir, s) {
  // un achat se lit comme une vente sur un graphique retourné : une seule logique pour les deux sens
  const X = dir === -1 ? E : E.map((b) => ({ t: b.t, o: -b.o, h: -b.l, l: -b.h, c: -b.c }));
  const back = (v) => (dir === -1 ? v : -v), n = X.length;
  const zone = (f) => ({ top: Math.max(back(f.top), back(f.bot)), bot: Math.min(back(f.top), back(f.bot)) });
  const P = 2, hi = [], lo = [];
  for (let i = P; i < n - P; i++) {
    let H = true, L = true;
    for (let j = i - P; j <= i + P; j++) if (j !== i) { if (X[j].h > X[i].h || (j < i && X[j].h === X[i].h)) H = false; if (X[j].l < X[i].l || (j < i && X[j].l === X[i].l)) L = false; }
    if (H) hi.push(i);
    if (L) lo.push(i);
  }
  const bull = [], bear = [];
  for (let i = 2; i < n; i++) {
    if (X[i].l > X[i - 2].h) bull.push({ top: X[i].l, bot: X[i - 2].h, e: i });
    if (X[i].h < X[i - 2].l) bear.push({ top: X[i - 2].l, bot: X[i].h, e: i });
  }
  const one = (from) => {
    const R = { n: 0, at: [], dead: -1 };
    const done = (k, info) => { R.n++; R.at.push({ k, t: E[k].t, ...info }); };
    // 1 · un swing high déjà formé est pris
    let k1 = -1, lvl1 = null;
    for (let k = from; k < n && k1 < 0; k++) { const p = hi.filter((i) => i + P < k && i >= from - 60 && X[i].h < X[k].h && !X.slice(i + 1, k).some((b) => b.h > X[i].h)); if (p.length) { k1 = k; lvl1 = X[p[p.length - 1]].h; } }
    if (k1 < 0) return R;
    done(k1, { lvl: back(lvl1) });
    // 2 · le dernier swing high formé ensuite est pris à son tour, et une FVG haussière intacte est repérée dessous
    let k2 = -1, lvl2 = null;
    for (let k = k1 + 1; k < n && k2 < 0; k++) { const p = hi.filter((i) => i >= k1 && i + P < k); if (p.length) { const i = p[p.length - 1]; if (X[k].h > X[i].h && !X.slice(i + 1, k).some((b) => b.h > X[i].h)) { k2 = k; lvl2 = X[i].h; } } }
    if (k2 < 0) return R;
    const cand = bull.filter((f) => f.e <= k2 + 1 && f.e >= from - 20 && f.bot < X[k2].c && !X.slice(f.e + 1, k2 + 1).some((b) => b.c < f.bot));
    if (!cand.length) { R.note = "2e prise faite, mais aucune FVG repérée pour la suite."; return R; }
    const sup = cand[cand.length - 1];
    done(k2, { lvl: back(lvl2), z: zone(sup) });
    // 3 · une bougie clôture à travers cette FVG
    let k3 = -1;
    for (let k = Math.max(k2, sup.e + 1); k < n && k3 < 0; k++) if (X[k].c < sup.bot) k3 = k;
    if (k3 < 0) return R;
    done(k3, { z: zone(sup) });
    // 4 · MSS : clôture sous le dernier swing low d'avant l'extrême, avec une FVG baissière laissée par la cassure
    let ext = k1;
    for (let k = k1; k <= k3; k++) if (X[k].h >= X[ext].h) ext = k;
    R.ext = back(X[ext].h);
    const lows = lo.filter((i) => i < ext && i >= from - 60);
    if (!lows.length) return R;
    const ml = X[lows[lows.length - 1]].l;
    let k4 = -1;
    for (let k = k3; k < n && k4 < 0; k++) { if (X[k].c > X[ext].h) { R.dead = k; return R; } if (X[k].c < ml) k4 = k; }
    if (k4 < 0) return R;
    const left = bear.filter((f) => f.e > ext + 1 && f.e <= k4 + 1);
    if (!left.length) { R.note = "MSS fait, mais la cassure n'a pas laissé de FVG."; return R; }
    const g = left[left.length - 1];
    done(Math.max(k4, g.e), { lvl: back(ml), z: zone(g) });
    R.zone = zone(g);
    // 5 et 6 · retour dans la FVG, rejet, puis bougie de displacement
    for (let k = Math.max(k4, g.e) + 1; k < n; k++) {
      if (X[k].c > X[ext].h) { R.dead = k; return R; }
      if (X[k].h < g.bot) continue;
      if (R.n < 5) done(k, { z: zone(g) });
      if (X[k].c > g.top) { R.note = "La FVG du MSS a été traversée en clôture : pas de rejet."; continue; }
      const a = X[k], b = X[k + 1];
      if (b && b.c < b.o && b.c <= (a.h + a.l) / 2) {
        done(k + 1, {}); R.note = "";
        R.open = X[k + 2] ? { t: E[k + 2].t, p: E[k + 2].o } : null;
        return R;
      }
    }
    return R;
  };
  // extrême repris = séquence annulée : on relit à partir de là
  let from = s, r = one(from);
  for (let g = 0; g < 8 && r.dead > 0; g++) { from = r.dead; const x = one(from); x.restart = true; r = x; }
  r.state = M15_STATES[r.n];
  return r;
}

/* swings H4 (motif de 3 bougies) : la dernière liquidité prise, et la prochaine encore intacte dans l'autre sens */
function h4Liquidity(H4, maxAge = 6) {
  const n = H4.length, sh = [], sl = [];
  for (let i = 1; i < n - 1; i++) {
    if (H4[i].h > H4[i - 1].h && H4[i].h > H4[i + 1].h) sh.push({ p: H4[i].h, i });
    if (H4[i].l < H4[i - 1].l && H4[i].l < H4[i + 1].l) sl.push({ p: H4[i].l, i });
  }
  const taken = (s, up) => { for (let k = s.i + 2; k < n; k++) if (up ? H4[k].h > s.p : H4[k].l < s.p) return k; return -1; };
  sh.forEach((s) => (s.k = taken(s, true))); sl.forEach((s) => (s.k = taken(s, false)));
  const ev = [...sh.filter((s) => s.k >= n - maxAge).map((s) => ({ side: "BSL", dir: -1, ...s })), ...sl.filter((s) => s.k >= n - maxAge).map((s) => ({ side: "SSL", dir: 1, ...s }))]
    .sort((a, b) => b.k - a.k || (a.dir === -1 ? b.p - a.p : a.p - b.p));
  const px = H4[n - 1].c;
  const bsl = sh.filter((s) => s.k < 0 && s.p > px).sort((a, b) => a.p - b.p)[0] || null;
  const ssl = sl.filter((s) => s.k < 0 && s.p < px).sort((a, b) => b.p - a.p)[0] || null;
  return { last: ev[0] || null, bsl: bsl && bsl.p, ssl: ssl && ssl.p };
}
if (typeof module !== "undefined") module.exports = { execSeq, h4Liquidity, EXEC_STEPS, M15_STATES };
