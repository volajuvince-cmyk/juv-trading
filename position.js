/* L'outil de position (comme « Position longue / courte » de TradingView) : dès que la séquence est confirmée, l'Analyse montre
   l'entrée, le stop derrière le dernier swing, TP1 à 1R (BE), l'objectif 1,5R et la prochaine liquidité. Niveaux fixés à la clôture de cassure. */
"use strict";

const POS_ST = { open: "En cours", tp1: "TP1 touché · stop à BE", tp2: "Objectif touché", be: "Sorti à BE", sl: "Stop touché" };
/* les liquidités devant : swings H1 et H4 encore intacts au-delà de l'entrée, avec les bougies connues à ce moment, la plus proche d'abord */
function posLiqs(r, d, en, t) {
  const out = [];
  for (const tf of ["H1", "H4"]) {
    const B = r.data[tf].filter((b) => b.t + TF_MS[tf] <= t).slice(-150), n = B.length;
    for (let i = n - 2; i > 0; i--) {
      const v = (b) => (d === 1 ? b.h : -b.l), p = v(B[i]);
      if (p <= v(B[i - 1]) || p <= v(B[i + 1]) || p <= d * en || B.slice(i + 1).some((b) => v(b) > p)) continue;
      out.push({ p: d * p, tf, n: `${d === 1 ? "BSL" : "SSL"} ${tf}` });
    }
  }
  return out.sort((a, b) => Math.abs(a.p - en) - Math.abs(b.p - en) || (a.tf === "H4" ? -1 : 1));
}
function posOf(r) {
  const x = r.x, d = r.dir;
  if (!r.zone || x.n !== 4 || mkOf(r.m).ref) return null;
  if (r.pos) return r.pos;
  const t = x.at[3].t + TF_MS[x.tf], en = x.open ? x.open.p : x.E[x.k].c, sl = x.ext, R = (en - sl) * d;
  if (!(R > 0)) return null;
  const P = { d, en, sl, r: R, t, tp1: en + d * PLAN.tp1 * R, tp2: en + d * PLAN.tp * R }, B = r.data.M15.filter((b) => b.t >= t);
  P.st = followPos(P, B); P.end = null;
  if (["sl", "be", "tp2"].includes(P.st)) for (let i = 1; i <= B.length; i++) if (followPos(P, B.slice(0, i)) === P.st) { P.end = B[i - 1].t; break; }
  // la cible : la première liquidité à 1R ou plus. Avant TP1, ce n'est pas une cible mais un obstacle possible (near)
  const Q = posLiqs(r, d, en, t), q = (o) => Math.abs(o.p - en) / R;
  P.liq = Q.find((o) => q(o) >= PLAN.tp1) || null; P.lr = P.liq ? q(P.liq) : null; P.near = Q.find((o) => q(o) >= 0.2 && q(o) < PLAN.tp1) || null;
  return (r.pos = P);
}
/* dessin : zone verte vers l'objectif, zone rouge vers le stop, de l'entrée jusqu'à la sortie (ou jusqu'aux bougies à venir) */
function posDraw(P, B, f) {
  return (g, X, Y, W, tag) => {
    const a = X(anIdx(B, P.t)), z = P.end ? X(anIdx(B, P.end)) : W, b = Math.min(W, Math.max(z, a + 70)); if (a == null || a > W || b < 0) return;
    const ye = Y(P.en), box = (p, c) => { const y = Y(p); g.fillStyle = c; g.fillRect(a, Math.min(y, ye), b - a, Math.abs(y - ye)); };
    const L = [[P.tp2, `Objectif 1,5R ${f(P.tp2)}`, TR_COL.up, []], [P.tp1, `TP1 · BE ${f(P.tp1)}`, TR_COL.up, [4, 3]], [P.en, `${P.d === 1 ? "Achat" : "Vente"} ${f(P.en)}`, "#fff", []], [P.sl, `Stop ${f(P.sl)}`, TR_COL.dn, []]];
    box(P.tp2, "rgba(38,166,154,.26)"); box(P.sl, "rgba(239,83,80,.3)");
    L.forEach(([p, , c, d]) => { g.setLineDash(d); g.strokeStyle = c; g.lineWidth = 1.3; g.beginPath(); g.moveTo(a, Y(p)); g.lineTo(b, Y(p)); g.stroke(); });
    if (P.liq && P.lr <= 5) { g.setLineDash([2, 4]); g.strokeStyle = "#60a5fa"; g.beginPath(); g.moveTo(Math.max(0, a - 40), Y(P.liq.p)); g.lineTo(W, Y(P.liq.p)); g.stroke(); }
    g.setLineDash([]);
    // les étiquettes à gauche de l'outil, comme dans la prévision ; à droite s'il n'y a pas la place
    const put = (s, y, c) => { const w = g.measureText(s).width + 14; tag(s, a - w > 2 ? a - w : W - w, y, c); };
    // en H4 et H1 l'outil est petit : une seule étiquette, les niveaux sont écrits sous le graphique
    if (Math.abs(Y(P.sl) - Y(P.tp2)) < 66) { put(P.d === 1 ? "Mon achat" : "Ma vente", ye, "#fff"); return; }
    L.forEach(([p, s, c]) => put(s, Y(p), c));
    if (P.liq && P.lr <= 5) put(`Liquidité ${P.liq.n} ${f(P.liq.p)}`, Y(P.liq.p), "#60a5fa");
  };
}
function posHtml(r) {
  const P = posOf(r); if (!P) return "";
  const f = anF(r), pc = (v) => `${v >= P.en ? "+" : "−"}${fmtNum((Math.abs(v - P.en) / P.en) * 100, 2)} %`;
  const c = [["Entrée", f(P.en), "", ""], ["Stop", f(P.sl), "sl", pc(P.sl)], ["TP1 · je passe à BE", f(P.tp1), "tp", pc(P.tp1)], ["Objectif 1,5R", f(P.tp2), "tp", pc(P.tp2)]];
  const lq = !P.liq ? "Pas de liquidité H1 ou H4 intacte à 1R ou plus." : `Prochaine liquidité : ${P.liq.n} à ${f(P.liq.p)}, soit ${fmtNum(P.lr, 1)}R. ${P.lr < PLAN.tp ? "Elle est avant ton objectif : le prix peut s'y retourner." : P.lr <= PLAN.max ? `Elle est dans ta limite de ${PLAN.max}R : tu peux la viser.` : `Elle est plus loin que ta limite de ${PLAN.max}R : ton objectif reste 1,5R.`}`;
  return `<div class="posi"><h3>Ma position · ${P.d === 1 ? "achat" : "vente"} <span class="posi-s s-${P.st}">${POS_ST[P.st]}</span></h3>
    <div class="am">${c.map(([a, b, k, p]) => `<div class="${k}"><small>${a}</small><b>${b}</b>${p ? `<small>${p}</small>` : ""}</div>`).join("")}</div>
    <p class="note">${lq}</p>${P.near ? `<p class="note k-warn">Attention : ${P.near.n} à ${f(P.near.p)}, avant TP1. Le prix peut s'y retourner.</p>` : ""}
    ${r.against ? `<p class="note k-bad">Contre le Daily ${anBT(r.bias)} : ce n'est pas un trade de ton plan.</p>` : ""}
    ${r.late ? `<p class="note">Séquence passée : ces niveaux servent à revoir le trade, pas à entrer maintenant.</p>` : r.k !== "aplus" ? `<p class="note">Hors de ton plan aujourd'hui : ces niveaux servent à t'entraîner.</p>` : ""}</div>`;
}
