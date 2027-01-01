/* Lecture d'un marché : biais journalier (Daily), FVG H4 puis H1 dans le même sens (filtre Fibonacci), puis scénarios projetés (A et B).
   Fonctions de calcul, sans affichage. Une projection = « si le prix fait ceci, alors il peut aller là ». Ni signal, ni certitude. */
"use strict";

/* lit une unité : en H4 et H1 la FVG valable donne la direction, en Daily c'est la théorie de Dow */
function readTf(B, tf, px, bias = 0) {
  const z = fibZone(B, tf, px, tf === "D" ? 0 : bias), s = z.s, f = z.f, d = tf === "D" ? dow(B).st : f ? f.dir : 0, at = atrArr(B), atr = at[at.length - 1];
  let react = -1; // -1 pas touchée · 0 touchée sans displacement · 1 avec displacement
  if (f) for (let i = f.iEnd + 1; i < B.length; i++) {
    if (react < 0 && (f.dir === 1 ? B[i].l <= f.top : B[i].h >= f.bot)) react = 0;
    if (react >= 0 && (B[i].c - B[i].o) * f.dir >= at[i]) react = 1;
  }
  const q = h4Liquidity(B, 3);
  return { B, s, d, atr, leg: z.leg, f, bad: z.bad, react, bsl: q.bsl, ssl: q.ssl, liq: d === 1 ? q.bsl : d === -1 ? q.ssl : null };
}

/* scénario principal et scénario d'annulation, avec les mêmes règles que la préparation de la semaine */
function forecast(R, px) {
  const names = { D: "Daily", H4: "H4", H1: "H1" }, at = R.H4.atr;
  const lv = (up) => ["H1", "H4", "D"].filter((k) => R[k]).map((k) => ({ p: up ? R[k].bsl : R[k].ssl, k, n: `${up ? "BSL" : "SSL"} ${names[k]}` })).filter((x) => x.p != null && (up ? x.p - px : px - x.p) >= at)
    .sort((x, y) => Math.abs(x.p - px) - Math.abs(y.p - px)).filter((x, i, l) => !i || Math.abs(x.p - l[i - 1].p) >= at);
  const up = lv(true), dn = lv(false), k = R.H4.f ? "H4" : R.H1.f ? "H1" : null;
  if (!k) return { d: 0, why: `Pas de FVG H4 ni H1 valable${R.D && R.D.d ? ` dans le sens du Daily ${R.D.d === 1 ? "haussier" : "baissier"}` : " dans la bonne zone Fibonacci"}`, up, dn };
  const f = R[k].f, d = f.dir, z = { k, n: names[k], f }, tg = d === 1 ? up : dn, op = d === 1 ? dn : up, inv = d === 1 ? f.bot : f.top;
  return { d, z, t1: tg[0] || null, t2: tg[1] || null, inv, invN: `la FVG ${z.n}`, opp: op.find((x) => (d === 1 ? x.p < inv : x.p > inv)) || null, up, dn };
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

/* plan de position du scénario A, avant confirmation : entrée au milieu de la zone, stop derrière elle,
   BE à 1R, puis mon objectif (tp2). L'entrée réelle attend la cassure en clôture. */
function planOf(F, R, px) {
  if (!F.d || !F.z) return null;
  const { top, bot } = F.z.f, d = F.d, pad = 0.15 * R.H4.atr, sl = d === 1 ? bot - pad : top + pad, mid = (top + bot) / 2;
  const en = d === 1 ? Math.min(mid, Math.max(px, bot)) : Math.max(mid, Math.min(px, top)), r = Math.abs(en - sl);
  const tp2 = en + d * PLAN.tp * r, near = F.t1 && (F.t1.p - en) * d > 0 && (tp2 - F.t1.p) * d > 0 ? F.t1 : null;
  return { d, en, sl, r, tp1: en + d * r, tp2, near };
}
