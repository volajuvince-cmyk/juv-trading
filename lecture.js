/* Lecture d'un marché en Weekly, Daily et H4, puis scénarios projetés (A et B) : fonctions de calcul, sans affichage.
   Une projection = « si le prix fait ceci, alors il peut aller là ». Ce n'est ni un signal ni une certitude. */
"use strict";

/* lit une unité de temps : structure, FVG utile, liquidités des deux côtés */
function readTf(B, px) {
  const s = structure(B, 3), d = s.st, at = atrArr(B), atr = at[at.length - 1], leg = legInfo(s), far = 6 * atr;
  const all = fvgList(B), near = all.filter((x) => (d === 1 ? px - x.top : x.bot - px) <= far), f = d ? pickFvg(near, d, px, leg) : null;
  let react = -1; // -1 pas touchée · 0 touchée sans displacement · 1 avec displacement
  if (f) for (let i = f.iEnd + 1; i < B.length; i++) {
    if (react < 0 && (d === 1 ? B[i].l <= f.top : B[i].h >= f.bot)) react = 0;
    if (react >= 0 && (B[i].c - B[i].o) * d >= at[i]) react = 1;
  }
  const q = h4Liquidity(B, 3);
  return { B, s, d, atr, leg, f, react, bsl: q.bsl, ssl: q.ssl, liq: d === 1 ? q.bsl : d === -1 ? q.ssl : null };
}

/* scénario principal et scénario d'annulation, avec les mêmes règles que la préparation de la semaine */
function forecast(R, px) {
  const { W, D, H4 } = R, a = W.d, b = D.d, names = { W: "Weekly", D: "Daily", H4: "H4" }, at = H4.atr;
  const lv = (up) => ["H4", "D", "W"].map((k) => ({ p: up ? R[k].bsl : R[k].ssl, k, n: `${up ? "BSL" : "SSL"} ${names[k]}` })).filter((x) => x.p != null && (up ? x.p - px : px - x.p) >= at)
    .sort((x, y) => Math.abs(x.p - px) - Math.abs(y.p - px)).filter((x, i, l) => !i || Math.abs(x.p - l[i - 1].p) >= at);
  const up = lv(true), dn = lv(false);
  if (a && b && a !== b) return { d: 0, why: "Le Weekly et le Daily se contredisent", up, dn };
  const d = b || a;
  if (!d) return { d: 0, why: "Pas de structure claire", up, dn };
  const z = ["H4", "D"].filter((k) => R[k].d === d && R[k].f).map((k) => ({ k, n: names[k], f: R[k].f })).sort((x, y) => (d === 1 ? y.f.top - x.f.top : x.f.bot - y.f.bot))[0] || null;
  const tg = d === 1 ? up : dn, op = d === 1 ? dn : up;
  let inv = z ? (d === 1 ? z.f.bot : z.f.top) : op.length ? op[0].p : null, invN = z ? `la ${d === 1 ? "BISI" : "SIBI"} ${z.n}` : op.length ? `la ${op[0].n}` : "";
  return { d, z, t1: tg[0] || null, t2: tg[1] || null, inv, invN, opp: op.find((x) => inv == null || (d === 1 ? x.p < inv : x.p > inv)) || null, wait: H4.d !== d, up, dn };
}

/* ce que la position est devenue depuis son entrée. Stop et objectif dans la même bougie : on compte le stop */
function followPos(P, B) {
  let be = false;
  for (const b of B) {
    const st = be ? P.en : P.sl;
    if (P.d === 1 ? b.l <= st : b.h >= st) return be ? "be" : "sl";
    if (P.d === 1 ? b.h >= P.tp2 : b.l <= P.tp2) return "tp2";
    if (P.d === 1 ? b.h >= P.tp1 : b.l <= P.tp1) be = true;
  }
  return be ? "tp1" : "open";
}

/* plan de position du scénario A : entrée au milieu de la zone, stop derrière elle,
   TP1 à 1R (le stop passe à l'entrée), TP2 à 2R. L'entrée réelle attend les 6 étapes. */
function planOf(F, R, px) {
  if (!F.d || !F.z) return null;
  const { top, bot } = F.z.f, d = F.d, pad = 0.15 * R.H4.atr, sl = d === 1 ? bot - pad : top + pad, mid = (top + bot) / 2;
  const en = d === 1 ? Math.min(mid, Math.max(px, bot)) : Math.max(mid, Math.min(px, top)), r = Math.abs(en - sl);
  const tp2 = en + d * 2 * r, near = F.t1 && (F.t1.p - en) * d > 0 && (tp2 - F.t1.p) * d > 0 ? F.t1 : null;
  return { d, en, sl, r, tp1: en + d * r, tp2, near };
}
