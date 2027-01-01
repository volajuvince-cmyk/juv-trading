/* Prévision de la semaine, dessinée sur le même graphique que l'Analyse (mêmes unités, mêmes bougies, même lecture) :
   l'outil Long ou Short (stop, TP1 à 1R puis BE, objectif), le chemin du scénario A et celui du scénario B.
   Les chemins avancent en heures de marché : la même prévision finit à la même heure en H4, H1, M30 et M15. */
"use strict";

const TR = { data: {} };
const TR_COL = { up: "#22c55e", dn: "#ff3b4a", a: "#ffffff", b: "#f59e0b", liq: "#a1a1aa" };
/* mesuré le 26/12/2026 : 2 ans de M15 (BTC, or PAXG, ETH), mar-mer-jeu dans mes sessions, 2 trades max par jour et par marché,
   entrée à l'ouverture après la cassure, BE à 1R, objectif 1,5R : 596 trades, +0,07R ± 0,09 en moyenne, avant frais.
   Avec l'ancien choix de zone (grand mouvement seulement) : 437 trades, +0,12R ± 0,11 */
const TR_TEST = "Sur 2 ans (BTC, or, ETH), tes règles lues mécaniquement : 47 % au stop, 17 % à BE, 36 % à 1,5R, soit +0,07R par trade avant frais et spread. L'écart possible (± 0,09R) est plus grand que ce gain : ce n'est pas encore une preuve.";
/* heure de Toronto affichée sur l'axe */
const trTime = (t, tf) => { if (tf === "D") return t / 1000; const d = new Date(t), l = new Date(d.toLocaleString("en-US", { timeZone: "America/Toronto" }) + " UTC"); return Math.round(l.getTime() / 1000); };
const trFmt = (m, v) => fmtNum(v, mkOf(m).pip ? 5 : m === "DXY" ? 3 : 2);

/* scénarios et position, à partir de la lecture de l'Analyse : les deux pages disent toujours la même chose */
function trData(m) {
  const r = AN.res[m], old = TR.data[m];
  if (!r) return null;
  if (old && old.r === r) return old;
  const px = r.px0, R = {};
  for (const k of ["D", "H4", "H1"]) if (r.data[k] && r.data[k].length >= 30) R[k] = readTf(r.data[k], k, px, r.bias);
  // la même zone que l'Analyse : celle suivie, même si une autre est plus proche ou plus récente
  if (R.H4) R.H4.f = r.zTf === "H4" ? r.zone : null;
  if (R.H1) R.H1.f = r.zTf === "H1" ? r.zone : null;
  for (const k of ["H4", "H1"]) if (R[k]) { const d = r.zTf === k ? r.dir : 0; R[k].d = d || (r.zone ? 0 : R[k].d); }
  const F = forecast(R, px), q = r.x;
  let P = mkOf(m).ref ? null : planOf(F, R, px); // le DXY ne se trade pas : pas de position
  if (P) {
    P.n = q.n; P.tf = q.tf; P.restart = !!q.restart;
    if (q.n === 4 && !r.late) {
      const en = q.open ? q.open.p : px, k = (q.ext - en) * -F.d;
      if (k > 0) {
        P = { ...P, en, sl: q.ext, r: k, conf: q.conf, tp1: en + F.d * PLAN.tp1 * k, tp2: en + F.d * PLAN.tp * k, real: true, near: null, t: q.open ? q.open.t : Date.now(), plan: r.k === "aplus" };
        P.st = q.open ? followPos(P, q.E.filter((b) => b.t >= q.open.t)) : "open";
      }
    }
  }
  // le rythme du marché : combien il avance d'habitude en une heure (médiane sur 12 heures, 300 dernières bougies H1)
  const H = r.data.H1.slice(-300), v = H.slice(12).map((b, i) => Math.abs(b.c - H[i].c) / 12).sort((a, b) => a - b);
  return (TR.data[m] = { m, r, R, px, F, P, pace: v[v.length >> 1] || R.H1.atr / 4 });
}

/* les chemins, en heures à partir de maintenant : [heures, prix] */
function trPaths(x) {
  const { F, P, pace } = x, px = x.r.px, h = (a, b) => Math.max(1, Math.abs(a - b) / pace), out = { paths: [], pos: null, hours: 0, prices: [] };
  if (!F.d) return out;
  const walk = (from, ps, wait = 0) => { let t = from[0], p = from[1]; return ps.map((q) => { t += h(p, q) + wait; wait = 0; p = q; return [t, q]; }); };
  const p0 = [0, px], z = F.z.f, inZ = px <= z.top && px >= z.bot, e = P ? P.en : inZ ? px : (z.top + z.bot) / 2;
  const pz = P && P.real ? p0 : [Math.abs(e - px) < pace ? 0 : h(px, e), e], add = (n, c, L) => { out.paths.push({ n, c, L }); out.hours = Math.max(out.hours, L[L.length - 1][0]); };
  if (P) {
    const s = P.en + F.d * 0.45 * P.r;
    if (!P.real) add("A", TR_COL.a, [p0, pz, ...walk(pz, [P.tp1, s, P.tp2], 2)]); // 2 h dans la zone, le temps de ma confirmation
    else if (P.st === "open") add("A", TR_COL.a, [p0, ...walk(p0, [P.tp1, s, P.tp2])]);
    else if (P.st === "tp1") add("A", TR_COL.a, [p0, ...walk(p0, [P.tp2])]);
    out.pos = { h: P.real ? null : pz[0], end: out.hours || 6 }; out.prices.push(P.sl, P.tp2);
  } else if (F.t1) { const g = F.t1.p - e; add("A", TR_COL.a, [p0, pz, ...walk(pz, [e + g * 0.55, e + g * 0.35, F.t1.p], 2)]); out.prices.push(F.t1.p); }
  if (F.inv != null && F.opp) {
    // liquidité opposée très loin : la flèche B montre seulement la direction, pour garder les bougies lisibles
    const all = Math.abs(F.opp.p - F.inv), room = 0.8 * Math.max(Math.abs((P ? P.tp2 : F.t1 ? F.t1.p : px) - F.inv), 6 * x.R.H4.atr), g = Math.min(all, room), s = -F.d;
    add("B", TR_COL.b, [pz, ...walk(pz, [F.inv + s * g * 0.4, F.inv + s * g * 0.1, F.inv + s * g])]);
    out.prices.push(F.inv + s * g, F.inv); out.far = all > room;
  }
  return out;
}
/* ajoute la prévision aux dessins de l'Analyse ; renvoie combien de bougies à venir il faut montrer */
function trAdd(S, x, tf, B, small) {
  const big = tf === "H4" || tf === "H1", bar = TF_MS[tf] / 3600000, last = B.length - 1, { F, P } = x, G = trPaths(x), f = (v) => trFmt(x.m, v);
  if (big) {
    S.prices.push(...G.prices);
    [F.d ? (P ? null : F.t1) : F.up[0], F.d ? (G.far ? null : F.opp) : F.dn[0]].forEach((o) => { if (!o) return; S.lines.push({ i: Math.max(0, last - 40), p: o.p, n: `${o.n} ${f(o.p)}`, c: TR_COL.liq, d: true }); S.prices.push(o.p); });
  }
  S.fc = (g, X, Y, W, tag) => {
    const Q = trPaths(x), w = X(1) - X(0), T = (h) => X(last) + (h / bar) * w;
    if (Q.pos) {
      const a = P.real ? X(anIdx(B, P.t)) : T(Q.pos.h), b = Math.min(W, Math.max(T(Q.pos.end), a + 60)), ye = Y(P.en), box = (p, c) => { const y = Y(p); g.fillStyle = c; g.fillRect(a, Math.min(y, ye), b - a, Math.abs(y - ye)); };
      if (a < W) {
        box(P.tp2, "rgba(38,166,154,.26)"); box(P.sl, "rgba(239,83,80,.3)");
        [[P.tp2, TR_COL.up, []], [P.tp1, TR_COL.up, [4, 3]], [P.en, "#fff", []], [P.sl, TR_COL.dn, []]].forEach(([p, c, d]) => { g.setLineDash(d); g.strokeStyle = c; g.lineWidth = 1.3; g.beginPath(); g.moveTo(a, Y(p)); g.lineTo(b, Y(p)); g.stroke(); });
        g.setLineDash([]);
        const tall = Math.abs(Y(P.sl) - Y(P.tp2)) > 66;
        [[P.en, P.d === 1 ? "Achat" : "Vente", "#fff"], [P.tp2, `Objectif ${rT(PLAN.tp)}`, TR_COL.up], ...(beOn() ? [[P.tp1, "1R · BE", TR_COL.up]] : []), [P.sl, "Stop", TR_COL.dn]].slice(0, tall ? 4 : 1).forEach(([p, s, c]) => tag(s, a - g.measureText(s).width - 14, Y(p), c));
      }
    }
    Q.paths.forEach((p) => {
      let L = p.L.map(([h, v]) => [T(h), Y(v)]), cut = false;
      if (L.some((q) => q[1] == null)) return;
      const k = L.findIndex((q) => q[0] > W - 24); // en M30 et M15, la suite est plus loin : le chemin s'arrête au bord
      if (k > 0) { const [a, b] = [L[k - 1], L[k]], u = (W - 24 - a[0]) / (b[0] - a[0]); L = [...L.slice(0, k), [W - 24, a[1] + (b[1] - a[1]) * u]]; cut = true; } else if (k === 0) return;
      g.setLineDash(p.n === "A" ? [] : [7, 5]); g.strokeStyle = p.c; g.lineWidth = 2.2; g.lineJoin = "round"; g.beginPath(); L.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke(); g.setLineDash([]);
      const [a, b] = L.slice(-2), r = Math.atan2(b[1] - a[1], b[0] - a[0]), wing = (d) => g.lineTo(b[0] - 11 * Math.cos(r + d), b[1] - 11 * Math.sin(r + d));
      g.fillStyle = p.c; if (!cut) { g.beginPath(); g.moveTo(b[0], b[1]); wing(-0.45); wing(0.45); g.fill(); }
      const c = [b[0] + 12, b[1]]; g.beginPath(); g.arc(c[0], c[1], 9, 0, 7); g.fill(); g.fillStyle = "#0a0a0c"; g.textAlign = "center"; g.fillText(p.n, c[0], c[1] + 0.5); g.textAlign = "left";
    });
  };
  return Math.round(Math.min(small ? 26 : big ? 64 : 28, Math.max(AN_AHEAD, G.hours / bar + (small ? 4 : 6))));
}

/* une durée de marché, en mots */
const trDur = (h) => (h < 20 ? `${Math.round(h)} h` : `${fmtNum(Math.round(h / 12) / 2, 1)} jour${h >= 42 ? "s" : ""} de marché`);
/* les deux scénarios en phrases courtes */
function trText(x) {
  const { F, m, P } = x, f = (v) => trFmt(m, v), px = x.r.px;
  if (!F.d) {
    const u = F.up[0], l = F.dn[0];
    return { d: 0, t: "Pas de prévision claire", a: `${F.why} : je ne force pas de scénario.`, b: u && l ? `Le prix est entre la ${l.n} ${f(l.p)} et la ${u.n} ${f(u.p)}. J'attends qu'il en prenne une.` : "J'attends une structure plus nette." };
  }
  const buy = F.d === 1, z = F.z, zn = `ma FVG ${buy ? "haussière" : "baissière"} ${z.n} (${f(z.f.bot)} – ${f(z.f.top)})`, inZ = px <= z.f.top && px >= z.f.bot, A = trPaths(x).paths.find((p) => p.n === "A");
  const go = P ? `mon objectif ${rT(PLAN.tp)} est à ${f(P.tp2)}` : F.t1 ? `il peut ${buy ? "monter" : "descendre"} vers la ${F.t1.n} ${f(F.t1.p)}` : `il peut continuer à ${buy ? "monter" : "descendre"}`;
  return {
    d: F.d, t: buy ? "Je cherche des achats" : "Je cherche des ventes", h: A ? A.L[A.L.length - 1][0] : null,
    a: P && P.real ? `Ma confirmation est faite en ${P.tf} : ${go}.` : `${inZ ? `Le prix est dans ${zn}.` : `Le prix revient dans ${zn}.`} Si une bougie ${ltfT()} confirme en clôture, ${go}.`,
    b: `Si une bougie ${z.n} clôture ${buy ? "sous" : "au-dessus de"} ${f(F.inv)}, le scénario A est annulé${F.opp ? ` et le prix peut aller vers la ${F.opp.n} ${f(F.opp.p)}` : ""}.`,
  };
}
/* ce qu'il a écrit et ce que l'application lit : on montre les écarts, on ne tranche pas */
function trDiff(x, w) {
  return ["H4", "H1"].filter((k) => w[k] && w[k].zone && zDir(w[k]) !== x.R[k].d).map((k) => { const g = (d) => (d === 1 ? "FVG haussière" : d === -1 ? "FVG baissière" : "aucune FVG valable"); return `${k} : toi ${g(zDir(w[k]))}, l'application ${g(x.R[k].d)}`; });
}
const TR_ST = {
  open: "Ni le stop ni TP1 n'ont été touchés. Si le prix s'est éloigné de l'entrée, je ne cours pas après.",
  tp1: "TP1 a été touché : stop à l'entrée (BE), j'attends l'objectif.", get tp2() { return `L'objectif ${rT(PLAN.tp)} a été touché : position terminée.`; },
  be: "TP1 puis le retour à l'entrée : sortie à BE.", sl: "Le stop a été touché : position terminée.",
};
function trHtml(m, w) {
  const x = trData(m); if (!x) return "";
  const t = trText(x), df = trDiff(x, w), { P } = x, f = (v) => trFmt(m, v);
  const pos = P ? `<div class="tr-pg">${[["Entrée" + (P.real ? "" : " prévue"), f(P.en), ""], ["Stop", f(P.sl), "sl"], ...(beOn() ? [["1R · je passe à BE", f(P.tp1), "tp"]] : []), [`Objectif ${rT(PLAN.tp)}`, f(P.tp2), "tp"]].map(([a, b, k]) => `<div class="${k}"><span>${a}</span><b>${b}</b></div>`).join("")}</div>
      <p class="note">${P.real ? `Cassure ${P.conf} confirmée ${anHr(P.t)}. ${TR_ST[P.st]}${P.plan ? "" : " <b>Hors de ton plan</b> : cette entrée ne compte pas."}` : P.n === 4 && x.r.late ? "Cette séquence est déjà passée : je n'y entre plus. Ces niveaux sont ceux de la prochaine, si elle se confirme." : P.n === 4 ? "La séquence est faite, mais le prix a dépassé le stop : scénario annulé." : `Rien n'est confirmé (${P.n}/4) : ces niveaux changeront à la clôture de cassure, avec le stop derrière le dernier swing.`}${P.near ? ` <span class="k-warn">La ${esc(P.near.n)} ${f(P.near.p)} est avant ton objectif : le prix peut s'y retourner.</span>` : ""}</p>` : "";
  return `<section class="card tr-c t-${t.d === 1 ? "up" : t.d ? "dn" : "no"}"><div class="sec-head"><div><small>Ma prévision · ${esc(m)}</small><h2>${t.t}</h2></div>${P ? `<button type="button" class="btn ghost" id="trRisk">Calculer mon risque</button>` : ""}</div>
    <div class="tr-ab"><div><b class="tr-a">A</b><p>${esc(t.a)}${t.h ? `<small>Au rythme habituel du marché : environ ${trDur(t.h)}.</small>` : ""}</p></div><div><b class="tr-b">B</b><p>${esc(t.b)}</p></div></div>
    ${pos}
    ${df.length ? `<div class="rule">${svg("warn", "ic")}<div><b>Pas d'accord avec toi.</b> ${esc(df.join(" · "))}. C'est toi qui décides.<div class="actions" style="margin-top:8px"><button type="button" class="btn ghost" id="trUse">Remplacer mes cases par cette lecture</button></div></div></div>` : ""}
    <details data-det="trk" ${AN.open.trk ? "open" : ""}><summary>Puis-je me fier à cette prévision ?</summary><p class="note">C'est une carte, pas une certitude. Les durées viennent du rythme moyen des 300 dernières heures : le prix peut aller plus vite, plus lentement, ou ailleurs. ${rgTest() ? TR_TEST : "Tes règles, avec cet objectif, n'ont pas été testées sur le passé : je n'ai pas de chiffres pour elles."}</p></details></section>`;
}
