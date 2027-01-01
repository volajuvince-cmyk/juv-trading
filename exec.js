/* JUV STRATÉGIE 3.0 (le biais journalier est vérifié avant, dans bougies.js) : le plan en chiffres et la confirmation d'entrée, lue bougie par bougie en M30 ou en M15.
   1. le prix arrive dans ma FVG H4 (ou H1) · 2. prise de liquidité · 3. FVG contraire tracée, sinon le breaker
   4. une bougie CLÔTURE au-delà : IFVG ou breaker confirmé, j'entre sans attendre de retest.
   Une mèche ou un rejet dans la FVG n'est pas une cassure. */
"use strict";

const PLAN = { tp1: 1, tp: 3, max: 3, trades: 2, losses: 2, lot: 0.01, risk: 0 }; // en R : BE à tp1, objectif tp, jamais plus loin que max ; puis mes limites du jour
/* ce que l'application lit. Ces valeurs sont celles de la 3.0 ; regles.js les remplace par les réglages de la personne */
const RULE = { day: true, pd: true, h4: true, h1: true, fib: true, clot: true, poi: ["FVG"], confs: ["IFVG", "Breaker"], ltf: ["M30", "M15"], cont: true };
const CONFS = ["IFVG", "Breaker"];
/* mes réglages, en mots */
const rT = (v) => `${String(v).replace(".", ",")}R`;
const maxOn = () => PLAN.max > PLAN.tp;  // ma limite est-elle plus loin que mon objectif ?
const beOn = () => PLAN.tp > PLAN.tp1;   // avec un objectif à 1R, je sors là où je passerais à BE
const beT = () => (beOn() ? "BE à 1R, " : "");
const lotT = () => String(PLAN.lot).replace(".", ",");
/* mon lot dans mes règles : fixe, ou calculé selon un risque en % de mon capital */
const lotP = () => (PLAN.risk ? `risque ${String(PLAN.risk).replace(".", ",")} %` : `lot ${lotT()}`);
const ltfT = (w = "ou") => RULE.ltf.join(` ${w} `);
const zNo = () => [RULE.h4 && "en H4", RULE.h1 && "en H1"].filter(Boolean).join(" ni ");
const suT = () => (RULE.confs.length === 2 ? "la FVG contraire, ou le breaker" : RULE.confs[0] === "IFVG" ? "la FVG contraire" : "le breaker");
const EXEC_STEPS = [
  ["Le prix arrive dans ma FVG", "Ma FVG H4 (ou H1), en premium pour vendre, en discount pour acheter."],
  ["Prise de liquidité", "En M30 ou M15, le prix dépasse un sommet pour vendre, un creux pour acheter. S'il en a déjà laissé un dans ma zone, c'est celui-là. Je n'entre pas encore."],
  ["FVG contraire tracée, sinon le breaker", "La FVG laissée par le mouvement qui est allé prendre la liquidité. S'il n'y en a pas, le bloc de bougies d'avant l'impulsion."],
  ["Cassure en clôture : j'entre", "Une bougie M30 ou M15 clôture au-delà. Une mèche ou un rejet ne compte pas."],
];
const M15_STATES = ["En attente", "Prix dans ma FVG", "Prise de liquidité faite", "FVG contraire ou breaker tracé", "Cassure confirmée"];

/* E = bougies {t,o,h,l,c} M30 ou M15 · dir = -1 vente, 1 achat · s = indice où le prix atteint la zone ·
   s0 = première arrivée de ce passage. Liquidité (vente) : un sommet de 3 bougies encore intact, et le plus haut depuis s0.
   Un petit sommet formé plus bas pendant un retour ne compte pas : les stops sont au-dessus du sommet laissé.
   co = continuation : s0 est alors le sommet de la première entrée, co.end la bougie où elle est finie. Le prix revient dans une FVG M15
   laissée depuis ce sommet, elle tient en clôture, et la liquidité est le dernier petit sommet formé depuis.
   g0 = la première bougie qui a le droit de confirmer : celle qui clôture avec la bougie H4 (ou H1) venue toucher ma zone, ou après.
   sweep = la liquidité H4 que la bougie s vient de prendre (retournement au-delà de ma zone) : la séquence part de là. */
function execSeq(E, dir, s, s0 = s, co = null, g0 = 0, sweep = null) {
  // un achat se lit comme une vente sur un graphique retourné : une seule logique pour les deux sens
  const X = dir === -1 ? E : E.map((b) => ({ t: b.t, o: -b.o, h: -b.l, l: -b.h, c: -b.c }));
  const back = (v) => (dir === -1 ? v : -v), n = X.length, P = 1;
  const zone = (f) => ({ top: Math.max(back(f.top), back(f.bot)), bot: Math.min(back(f.top), back(f.bot)) });
  const hi = [], gaps = [];
  for (let i = P; i < n - P; i++) {
    let H = true;
    for (let j = i - P; j <= i + P; j++) if (j !== i && (X[j].h > X[i].h || (j < i && X[j].h === X[i].h))) H = false;
    if (H) hi.push(i);
  }
  for (let i = 2; i < n; i++) {
    const w = X.slice(Math.max(0, i - 14), i), avg = w.reduce((a, b) => a + b.h - b.l, 0) / w.length;
    if (X[i].l - X[i - 2].h > 0.1 * avg) gaps.push({ top: X[i].l, bot: X[i - 2].h, e: i });
  }
  // continuation : les FVG laissées dans mon sens. hold = la plus récente que la bougie k touche et qui tient après elle
  const F = [], lim = co ? co.end : n;
  if (co) for (let i = s0 + 2; i < n; i++) {
    const w = X.slice(Math.max(0, i - 14), i), avg = w.reduce((a, b) => a + b.h - b.l, 0) / w.length;
    if (X[i - 2].l - X[i].h > 0.1 * avg) { let q = i + 1; while (q < n && X[q].c <= X[i - 2].l) q++; F.push({ top: X[i - 2].l, bot: X[i].h, e: i, k: q }); }
  }
  const hold = (k) => { for (let q = F.length - 1; q >= 0; q--) if (F[q].e < k && F[q].k > k && F[q].bot <= X[k].h) return F[q]; return null; };
  // bloc de bougies contraires juste avant l'impulsion qui a pris la liquidité
  const block = (a) => {
    let j = a + 1; while (j >= Math.max(0, a - 3) && !(X[j] && X[j].c < X[j].o)) j--;
    if (j < 0 || j < a - 3) return null;
    let i = j; while (i > 0 && j - i < 4 && X[i - 1].c < X[i - 1].o) i--;
    const b = X.slice(i, j + 1);
    return { top: Math.max(...b.map((x) => x.h)), bot: Math.min(...b.map((x) => x.l)), e: j };
  };
  const top = []; for (let i = s0; i < n; i++) top[i] = i > s0 ? Math.max(top[i - 1], X[i].h) : X[i].h; // le plus haut depuis l'arrivée
  const hist = [];
  const one = (from) => {
    const R = { n: 1, at: [{ t: E[from].t }], dead: -1 };
    let sw = null, ext = -1, a = -1, sup = null, tk = -1, fv = null;
    for (let k = from; k < lim; k++) {
      const dans = co && hold(k), here = !co || !!dans;
      if (co) { // le prix est-il revenu dans une FVG ? Si elle cède en clôture, tout est à refaire
        if (fv && fv.k <= k) { fv = sw = sup = null; }
        if (!sw && dans && dans !== fv) { fv = dans; tk = k; }
        if (!fv) continue;
      }
      let i = -1; // dernier swing encore intact, pris par cette bougie
      for (let q = hi.length - 1; here && q >= 0 && hi[q] >= (co ? s0 + 1 : from - 60); q--) {
        const h = hi[q]; if (h + P >= k || X[h].h >= X[k].h || (!co && h > s0 && X[h].h < top[h])) continue;
        let free = true; for (let z = h + 1; z < k; z++) if (X[z].h > X[h].h) { free = false; break; }
        if (free) { i = h; break; }
      }
      if (i >= 0) {
        if (co && dans !== fv) { fv = dans; tk = k; } // la FVG où la liquidité est prise
        sw = { t: E[k].t, lvl: back(X[i].h), k }; ext = k;
        a = i; for (let z = i; z <= k; z++) if (X[z].l < X[a].l) a = z; // départ de l'impulsion
        if (sweep != null && k === s) sw.lvl = sweep;
      } else if (sweep != null && k === s && from === s) { // aucun petit sommet récent : l'impulsion part du dernier creux
        sw = { t: E[k].t, lvl: sweep, k }; ext = k;
        a = k; while (a > 0 && !(a < k && X[a].l <= X[a - 1].l && X[a].l < X[a + 1].l)) a--;
      } else if (sw && X[k].h > X[ext].h) ext = k;
      if (!sw) continue;
      const find = (k) => { // ce que je dois casser, connu avant la bougie k : la FVG la plus récente de l'impulsion, donc la plus proche du prix
        const alive = (f) => { for (let z = Math.max(f.e + 1, g0); z < k; z++) if (X[z].c < f.bot) return false; return true; };
        const g = RULE.confs.includes("IFVG") && gaps.filter((f) => f.e > a && f.e <= ext + 1 && f.e < k && alive(f)).pop();
        if (g) return { ...g, conf: "IFVG" };
        const b = RULE.confs.includes("Breaker") && block(a);
        return b && b.e < k && alive(b) ? { ...b, conf: "Breaker" } : null;
      };
      sup = find(k);
      if (sup && k >= g0 && X[k].c < sup.bot) {
        if (co) { R.fv = fv; R.at[0].t = E[tk].t; }
        R.n = 4; R.conf = sup.conf; R.ext = back(X[ext].h);
        R.at.push(sw, { t: E[Math.max(sup.e, sw.k)].t, z: zone(sup), conf: sup.conf }, { t: E[k].t, z: zone(sup), conf: sup.conf });
        R.k = k; R.open = X[k + 1] ? { t: E[k + 1].t, p: E[k + 1].o } : null;
        hist.push({ k, conf: R.conf, ext: R.ext, open: R.open });
        // stop touché avant l'objectif : cette cassure a échoué, on relit une nouvelle séquence à partir de là
        const en = X[k + 1] ? X[k + 1].o : X[k].c, r = X[ext].h - en;
        for (let z = k + 1; z < n && r > 0; z++) { if (X[z].h >= X[ext].h) { R.dead = z; break; } if (X[z].l <= en - PLAN.tp * r) break; }
        return R;
      }
      if (k === n - 1) sup = find(n); // la FVG que la dernière bougie vient de laisser compte déjà : je la trace tout de suite
    }
    if (co) { R.fv = fv; if (fv) R.at[0].t = E[tk].t; else R.n = 0; }
    if (sw) { R.n = 2; R.at.push(sw); R.ext = back(X[ext].h); }
    if (sup) { R.n = 3; R.conf = sup.conf; R.at.push({ t: E[Math.max(sup.e, sw.k)].t, z: zone(sup), conf: sup.conf }); }
    else if (sw) R.note = `Liquidité prise, il manque encore ${suT()}.`;
    return R;
  };
  let r = one(s);
  for (let g = 0; g < 60 && r.dead > 0 && r.dead < Math.min(lim, n - 1); g++) { r = one(r.dead); r.restart = true; }
  r.state = M15_STATES[r.n]; r.hist = hist;
  r.need = !co && r.n === 1 && X[n - 1].h < top[n - 1] ? back(top[n - 1]) : null; // le sommet laissé, à dépasser
  if (co) { if (r.n < 4 && lim < n) return null; if (r.fv) r.fv = { ...zone(r.fv), t: E[r.fv.e].t }; }
  return r;
}
/* la continuation : ma première entrée est confirmée (B = { t, sl, tgt }), et le prix n'a touché ni son stop ni la liquidité visée.
   Lue en M15 seulement, à partir de « after ». Renvoie null si elle n'est plus possible. */
function readCont(M15, dir, B, after) {
  const v = (b) => (dir === -1 ? b.h : -b.l), w = (b) => (dir === -1 ? b.l : -b.h), sl = -dir * B.sl, tg = -dir * B.tgt;
  let s0 = -1, end = M15.length, start = -1;
  for (let i = 0; i < M15.length; i++) {
    const b = M15[i];
    if (b.t < B.t) { if (v(b) >= sl) s0 = i; continue; }
    if (start < 0 && b.t >= after) start = i;
    if (v(b) >= sl || w(b) <= tg) { end = i; break; }
  }
  if (s0 < 0 || start < 0 || start >= end) return null;
  const r = execSeq(M15, dir, start, s0, { end });
  return r && r.n ? { tf: "M15", start, E: M15, ...r, cont: { ...r.fv, tgt: B.tgt } } : null;
}

/* deux bougies M15 = une bougie M30 (seulement si la M30 est terminée) */
function m30From(B) {
  const out = [], S = 1800000, end = B.length ? B[B.length - 1].t + 900000 : 0;
  B.forEach((b) => {
    const t = Math.floor(b.t / S) * S, w = out[out.length - 1];
    if (w && w.t === t) { w.h = Math.max(w.h, b.h); w.l = Math.min(w.l, b.l); w.c = b.c; } else out.push({ ...b, t });
  });
  return out.filter((b) => b.t + S <= end);
}
/* l'heure où clôture la bougie de l'unité B qui contient l'instant t */
function closeOf(B, tf, t) {
  let i = B.length - 1; while (i > 0 && B[i].t > t) i--;
  return B[i].t + TF_MS[tf] * (Math.floor((t - B[i].t) / TF_MS[tf]) + 1);
}
/* à égalité entre M30 et M15 : celle dont la FVG contraire (ou la liquidité prise) est la plus proche du prix. Le prix monte, mes niveaux montent avec lui ; sinon le M30 */
function nearSeq(a, b, dir) {
  if (a.n !== b.n) return b.n > a.n ? b : a;
  const v = (x) => (x.n === 3 ? (dir === -1 ? x.at[2].z.bot : -x.at[2].z.top) : x.n === 2 ? -dir * x.at[1].lvl : 0);
  return v(b) > v(a) ? b : a;
}
/* lit la confirmation dans les deux unités et garde la plus avancée ; à égalité, voir nearSeq.
   z = zone avec z.tEnd : l'heure où la FVG est terminée, on ne compte pas un contact avant ;
   z.bars : la bougie H4 (ou H1) qui touche ma zone doit d'abord clôturer sans la casser. Avant, je ne trace rien (gate = l'heure attendue) ;
   z.after : je lis la séquence suivante à partir de là, sans oublier le sommet laissé au début du passage */
function readExec(M15, dir, z, hours = 24) {
  const read = (E, tf) => {
    if (!E.length) return { tf, n: 0, at: [], state: M15_STATES[0], start: -1, E };
    // début du passage en cours dans la zone : le premier contact, sans coupure de plus de 24 h. Ce point ne bouge pas pendant la séquence.
    let start = -1, s0 = -1, prev = E[E.length - 1].t;
    for (let i = E.length - 1; i >= 0 && E[i].t >= (z.tEnd || 0) && prev - E[i].t <= hours * 3600000; i--) if (E[i].h >= z.bot && E[i].l <= z.top) { s0 = i; prev = E[i].t; if (E[i].t >= (z.after || 0)) start = i; }
    if (start < 0) return { tf, n: 0, at: [], state: M15_STATES[0], start, E };
    const ms = TF_MS[tf], gate = z.bars ? closeOf(z.bars, z.tf, E[s0].t) : 0;
    if (gate > M15[M15.length - 1].t + TF_MS.M15) return { tf, start, E, n: 1, at: [{ t: E[start].t }], state: M15_STATES[1], hist: [], need: null, dead: -1, gate };
    let g0 = 0; while (gate && g0 < E.length && E[g0].t + ms < gate) g0++;
    return { tf, start, E, ...execSeq(E, dir, start, s0, null, g0) };
  };
  if (RULE.ltf.length === 1) return RULE.ltf[0] === "M30" ? read(m30From(M15), "M30") : read(M15, "M15");
  const a = read(m30From(M15), "M30"), b = read(M15, "M15");
  return nearSeq(a, b, dir);
}
/* ma zone n'a pas tenu, ou le prix est passé de l'autre côté : il va chercher les liquidités H4 au-delà. Tant qu'elles ne sont pas toutes prises,
   pas de retournement. Quand la dernière est prise, je lis la même séquence à partir de là : liquidité, FVG contraire la plus proche, clôture.
   lim = jusqu'où je compte : le dernier vrai sommet du Daily (vente) ou son dernier vrai creux (achat), celui qui mettrait la tendance en alerte. */
function beyond(data, dir, z, lim) {
  const M15 = data.M15, up = (b) => (dir === -1 ? b.h : -b.l), dn = (b) => (dir === -1 ? b.l : -b.h), far = dir === -1 ? z.top : -z.bot, near = dir === -1 ? z.bot : -z.top, cap = -dir * lim;
  let i = M15.length - 1; while (i > 0 && M15.length - i < 288 && dn(M15[i]) >= near) i--; // le départ : la dernière bougie encore avant ma zone (3 jours au plus)
  const t0 = M15[i].t, S = M15.slice(i), P = [];
  posLiqs({ data }, -dir, dir === -1 ? z.top : z.bot, t0).filter((q) => q.tf === "H4" && -dir * q.p <= cap).forEach((q) => { if (!P.some((o) => o.p === q.p)) P.push({ p: q.p }); });
  if (!P.length && cap > far) P.push({ p: lim });
  if (!P.length) return null;
  P.forEach((q) => { const b = S.find((k) => up(k) >= -dir * q.p); q.t = b ? b.t : null; });
  const left = P.filter((q) => q.t == null), last = P[P.length - 1].p, R = { dir, z, P, left, x: null };
  if (left.length) return R;
  const read = (E, tf) => { const s = E.findIndex((b) => b.t + TF_MS[tf] > t0 && up(b) >= -dir * last); return s < 0 ? { tf, n: 0, at: [], E } : { tf, E, start: s, ...execSeq(E, dir, s, s, null, 0, last) }; };
  const L = RULE.ltf.map((tf) => read(tf === "M30" ? m30From(M15) : M15, tf));
  R.x = L.length > 1 ? nearSeq(L[0].tf === "M30" ? L[0] : L[1], L[0].tf === "M30" ? L[1] : L[0], dir) : L[0];
  return R;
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
if (typeof module !== "undefined") module.exports = { execSeq, readExec, m30From, h4Liquidity, EXEC_STEPS, M15_STATES, PLAN, RULE };
